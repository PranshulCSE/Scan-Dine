// Customer APIs for the bill: preview, coupon, request bill, cancel bill.
//
// Session status flow:   active  <-->  bill_requested  -->  paid
//   active          customers can order
//   bill_requested  bill is FROZEN, waiting for payment (no new orders)

import { Session } from "../models/Session.js";
import { Table } from "../models/Table.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import {
  buildBill,
  calculateBill,
  findUsableCoupon,
  freezeBill,
  getSessionSubtotal,
  settingsFromSnapshot,
  supersedeOpenOnlinePayments,
} from "../utils/billing.js";
import { Settings } from "../models/Settings.js";
import { emitToAdmins, emitToSession } from "../socket/index.js";
import { isRazorpayConfigured } from "../config/razorpay.js";

const EMPTY_BILL = { subtotal: 0, discount: 0, gstPercent: 0, gstIncluded: false, gstAmount: 0, total: 0 };

// Updates the table colour on the admin "Tables" screen
const setTableStatus = async (session, status) => {
  const table = await Table.findOneAndUpdate(
    { _id: session.table, currentSession: session._id },
    { status },
    { new: true }
  );
  if (table) {
    emitToAdmins("table:statusChanged", { tableId: table._id, tableNumber: table.tableNumber, status });
  }
  return table;
};

// GET /api/sessions/me/bill
// Before the bill is requested: a live preview. After: the frozen bill.
export const getBill = asyncHandler(async (req, res) => {
  const session = req.customerSession;

  if (session.status !== "active") {
    return sendResponse(res, 200, {
      isFrozen: true,
      status: session.status,
      couponCode: session.couponCode,
      bill: session.billSnapshot,
    });
  }

  const { bill, coupon, couponProblem } = await buildBill(session);
  sendResponse(res, 200, {
    isFrozen: false,
    status: session.status,
    couponCode: coupon ? coupon.code : null,
    couponProblem,
    bill,
  });
});

// Saves the coupon on the session (or removes it when coupon is null).
// If the bill is already frozen, the frozen amounts are recalculated too.
const saveCoupon = async (session, coupon, phone) => {
  const update = { couponCode: coupon ? coupon.code : null, couponPhone: coupon ? phone : null };
  let bill = null;
  const oldTotal = session.billSnapshot?.total ?? null;

  if (session.status === "bill_requested") {
    // keep the GST rule that was saved when the bill was requested
    const settings = settingsFromSnapshot(session.billSnapshot);
    const { subtotal } = await getSessionSubtotal(session);
    bill = calculateBill({ subtotal, coupon, settings });
    update.billSnapshot = bill;
  }

  // billVersion is checked on EVERY coupon change (active tables too), so a change made at the
  // same moment by another request is never silently overwritten
  const filter = { _id: session._id, status: session.status, paymentStatus: "unpaid", billVersion: session.billVersion ?? 0 };
  update.$inc = { billVersion: 1 };
  const updated = await Session.findOneAndUpdate(filter, update, { new: true });
  if (!updated) throw new ApiError(409, "Your table changed just now. Please refresh and try again.");

  if (bill) {
    // Only a real change of the amount makes an open online payment invalid
    if (oldTotal !== bill.total) await supersedeOpenOnlinePayments(session._id, bill.total);

    const table = await Table.findById(session.table).select("tableNumber");
    emitToSession(session._id, "bill:updated", { billSnapshot: bill, couponCode: updated.couponCode });
    emitToAdmins("bill:updated", { sessionId: session._id, tableNumber: table ? table.tableNumber : null, total: bill.total });
  }
  return updated;
};

// POST /api/sessions/me/coupon   Body: { code }
export const applyCoupon = asyncHandler(async (req, res) => {
  const session = req.customerSession;

  if (!["active", "bill_requested"].includes(session.status) || session.paymentStatus === "paid") {
    throw new ApiError(409, "Coupons cannot be applied now.");
  }

  const { subtotal } = await getSessionSubtotal(session);
  if (subtotal <= 0) throw new ApiError(400, "Place an order first, then apply your coupon.");

  const coupon = await findUsableCoupon(req.body.code, subtotal, req.customer.phone);
  // Same coupon already applied by this guest: avoid unnecessary billVersion bump / socket events
  const sameCoupon = session.couponCode === coupon.code && session.couponPhone === req.customer.phone;
  const fresh = sameCoupon ? session : await saveCoupon(session, coupon, req.customer.phone);
  if (!fresh) throw new ApiError(409, "Your table changed just now. Please refresh and try again.");

  const { bill } = fresh.status === "active" ? await buildBill(fresh) : { bill: fresh.billSnapshot };

  // Use the code that was really saved on the session
  sendResponse(res, 200, { couponCode: fresh.couponCode, bill }, `Coupon ${fresh.couponCode} applied. You save ₹${bill.discount}!`);
});

// DELETE /api/sessions/me/coupon
export const removeCoupon = asyncHandler(async (req, res) => {
  const session = req.customerSession;

  if (!["active", "bill_requested"].includes(session.status) || session.paymentStatus === "paid") {
    throw new ApiError(409, "The coupon cannot be changed now.");
  }

  // No coupon applied: avoid unnecessary billVersion bump / socket events
  const fresh = session.couponCode ? await saveCoupon(session, null, null) : session;
  if (!fresh) throw new ApiError(409, "Your table changed just now. Please refresh and try again.");

  const { bill } = fresh.status === "active" ? await buildBill(fresh) : { bill: fresh.billSnapshot };

  sendResponse(res, 200, { couponCode: null, bill }, "Coupon removed");
});

// POST /api/sessions/me/request-bill
// Freezes the bill and tells the restaurant staff that this table wants to pay.
export const requestBill = asyncHandler(async (req, res) => {
  const session = req.customerSession;

  if (session.status === "bill_requested") throw new ApiError(409, "The bill has already been requested.");
  if (session.status !== "active") throw new ApiError(409, "This table session is finished.");

  // Calculates the bill and freezes it (throws if the session changed in the meantime)
  const { session: updated, bill, couponProblem } = await freezeBill(session);

  const table = await setTableStatus(updated, "bill_requested");
  const tableNumber = table ? table.tableNumber : null;

  // Alert the staff dashboard, and switch the other guests' phones to the bill screen
  emitToAdmins("bill:requested", {
    sessionId: updated._id,
    tableNumber,
    total: bill.total,
    requestedAt: updated.billRequestedAt,
  });
  emitToSession(updated._id, "session:statusChanged", { status: "bill_requested", billSnapshot: bill });

  sendResponse(
    res,
    200,
    { status: updated.status, couponCode: updated.couponCode, couponProblem, bill },
    "Bill requested. You can pay now."
  );
});

// POST /api/sessions/me/pay-at-counter
// The customer says "I will pay at the counter". This is NOT a payment: it only tells
// the staff what to expect. The bill becomes paid when staff press "Mark as paid".
export const payAtCounter = asyncHandler(async (req, res) => {
  const session = req.customerSession;

  if (session.status !== "bill_requested") throw new ApiError(409, "Please request the bill first.");

  // All orders were cancelled: there is nothing to pay
  if (session.billSnapshot.subtotal <= 0) {
    throw new ApiError(400, "There is nothing to pay on this bill. Please ask the staff.");
  }

  const settings = await Settings.getSettings();
  // "Online only" is respected only while online payment can really work.
  // Otherwise guests would be locked out of paying completely.
  if (settings.payOnlineMandatory && isRazorpayConfigured) {
    throw new ApiError(403, "This restaurant accepts online payment only. Please pay online.");
  }

  const updated = await Session.findOneAndUpdate(
    { _id: session._id, status: "bill_requested", paymentStatus: "unpaid" },
    { payPreference: "counter" },
    { new: true }
  );
  if (!updated) throw new ApiError(409, "The bill changed just now. Please refresh.");

  const table = await Table.findById(updated.table).select("tableNumber");
  emitToAdmins("payment:counterRequested", {
    sessionId: updated._id,
    tableNumber: table ? table.tableNumber : null,
    total: updated.billSnapshot.total,
  });

  sendResponse(res, 200, { payPreference: "counter", total: updated.billSnapshot.total }, "Please visit the counter. Our staff will confirm your payment.");
});

// POST /api/sessions/me/cancel-bill
// "I want to order something more": the bill is un-frozen and ordering opens again.
export const cancelBill = asyncHandler(async (req, res) => {
  const session = req.customerSession;

  if (session.status !== "bill_requested") throw new ApiError(409, "There is no bill request to cancel.");

  const updated = await Session.findOneAndUpdate(
    { _id: session._id, status: "bill_requested", paymentStatus: "unpaid" },
    { status: "active", billSnapshot: EMPTY_BILL, billRequestedAt: null, payPreference: null, $inc: { billVersion: 1 } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, "The bill cannot be cancelled now.");

  // An online payment that was opened for the frozen bill must not be used any more
  await supersedeOpenOnlinePayments(updated._id);

  const table = await setTableStatus(updated, "occupied");

  emitToAdmins("bill:cancelled", { sessionId: updated._id, tableNumber: table ? table.tableNumber : null });
  emitToSession(updated._id, "session:statusChanged", { status: "active", billSnapshot: EMPTY_BILL });

  sendResponse(res, 200, { status: updated.status }, "Bill request cancelled. You can order more items.");
});
