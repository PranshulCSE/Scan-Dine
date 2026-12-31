// All the bill maths lives here, in ONE place:
// subtotal -> coupon discount -> GST -> final total.
// The frontend never calculates money. It only shows what this file returns.

import { Coupon } from "../models/Coupon.js";
import { CouponUsage } from "../models/CouponUsage.js";
import { Order } from "../models/Order.js";
import { Payment } from "../models/Payment.js";
import { Session } from "../models/Session.js";
import { Settings } from "../models/Settings.js";
import { Table } from "../models/Table.js";
import { ApiError } from "./ApiError.js";
import { round2 } from "./money.js";
import { emitToAdmins, emitToSession } from "../socket/index.js";

// Adds up the orders of a session. Cancelled orders are not charged.
// We use session.orders (orders that are really linked to the session).
export const getSessionSubtotal = async (session) => {
  const orders = await Order.find({ _id: { $in: session.orders } })
    .select("orderTotal status")
    .lean();

  const chargeable = orders.filter((order) => order.status !== "cancelled");
  const subtotal = round2(chargeable.reduce((sum, order) => sum + order.orderTotal, 0));

  return { subtotal, chargeableCount: chargeable.length };
};

// Checks if a coupon can be used right now. Returns the coupon if yes,
// or throws an ApiError with a clear message the customer can understand.
export const findUsableCoupon = async (code, subtotal, phone) => {
  const coupon = await Coupon.findOne({ code: String(code).trim().toUpperCase() });

  if (!coupon || !coupon.isActive) throw new ApiError(400, "This coupon code is not valid");
  if (coupon.expiryDate && coupon.expiryDate < new Date()) throw new ApiError(400, "This coupon has expired");
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    throw new ApiError(400, "This coupon has been fully used");
  }
  if (subtotal < coupon.minOrderValue) {
    throw new ApiError(400, `This coupon needs a minimum order of ₹${coupon.minOrderValue}`);
  }

  // How many times has this phone number already used this coupon?
  const timesUsed = await CouponUsage.countDocuments({ coupon: coupon._id, phone });
  if (timesUsed >= coupon.perUserLimit) throw new ApiError(400, "You have already used this coupon");

  return coupon;
};

// The core calculation. Pure maths: no database, so it is easy to test.
//
//   subtotal        = total of all orders
//   discount        = coupon amount (never more than the subtotal)
//   GST (extra)     = (subtotal - discount) x GST%        -> added on top
//   GST (included)  = part of (subtotal - discount) that is already GST
export const calculateBill = ({ subtotal, coupon, settings }) => {
  let discount = 0;

  if (coupon) {
    discount = coupon.type === "percent" ? (subtotal * coupon.value) / 100 : coupon.value;

    // A percentage coupon may have a maximum (like "10% off, up to ₹100")
    if (coupon.type === "percent" && coupon.maxDiscount !== null && coupon.maxDiscount !== undefined) {
      discount = Math.min(discount, coupon.maxDiscount);
    }
    discount = round2(Math.min(discount, subtotal));
  }

  const afterDiscount = round2(subtotal - discount);

  let gstPercent = 0;
  let gstAmount = 0;
  let total = afterDiscount;

  if (settings.gstEnabled) {
    gstPercent = settings.gstPercent;

    if (settings.priceIncludesGst) {
      // Menu prices already contain GST: we only show how much of the total is GST
      gstAmount = round2(afterDiscount - afterDiscount / (1 + gstPercent / 100));
      total = afterDiscount;
    } else {
      gstAmount = round2((afterDiscount * gstPercent) / 100);
      total = round2(afterDiscount + gstAmount);
    }
  }

  return {
    subtotal: round2(subtotal),
    discount,
    gstPercent,
    gstIncluded: Boolean(settings.gstEnabled && settings.priceIncludesGst),
    gstAmount,
    total,
  };
};

// Once a bill is frozen, its GST rule must not change even if the admin edits the
// settings later. So when we recalculate a frozen bill, we use the GST rule that
// was saved inside the bill itself.
export const settingsFromSnapshot = (snapshot) => ({
  gstEnabled: snapshot.gstPercent > 0,
  gstPercent: snapshot.gstPercent,
  priceIncludesGst: Boolean(snapshot.gstIncluded),
});

// Builds the bill for a session RIGHT NOW (used for the preview before the bill is frozen).
// If the session has a coupon that is no longer usable, the bill is made without it
// and "couponProblem" explains why.
// Pass the frozen snapshot to keep the GST rule that was used when the bill was requested.
export const buildBill = async (session, frozenSnapshot = null) => {
  const settings = frozenSnapshot ? settingsFromSnapshot(frozenSnapshot) : await Settings.getSettings();
  const { subtotal, chargeableCount } = await getSessionSubtotal(session);

  let coupon = null;
  let couponProblem = null;

  if (session.couponCode) {
    try {
      coupon = await findUsableCoupon(session.couponCode, subtotal, session.couponPhone);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      couponProblem = error.message;
    }
  }

  const bill = calculateBill({ subtotal, coupon, settings });
  return { bill, coupon, couponProblem, chargeableCount };
};

// Freezes the bill of an ACTIVE session (status becomes "bill_requested").
// Used when the customer taps "Request Bill" and also when staff take payment
// for a table that never requested the bill.
// Returns { session, bill, couponProblem } or throws an ApiError.
export const freezeBill = async (session) => {
  const { bill, coupon, couponProblem, chargeableCount } = await buildBill(session);
  if (chargeableCount === 0) throw new ApiError(400, "There are no orders on this table yet, so there is nothing to bill.");
  // Only free (Rs. 0) items: nothing can be paid, so the bill could never be settled. Staff close the table instead.
  if (bill.subtotal <= 0) throw new ApiError(400, "Your bill is Rs. 0 (only free items). Please ask the staff to close the table.");

  // The update works ONLY if the session is still "active" AND its billVersion is exactly
  // what we read. billVersion goes up whenever an order is added or cancelled, so if anything
  // changed while we were calculating (a new order, or a cancelled one), the bill we calculated
  // would be wrong, so we stop and ask to try again.
  const updated = await Session.findOneAndUpdate(
    { _id: session._id, status: "active", billVersion: session.billVersion ?? 0 },
    {
      status: "bill_requested",
      billSnapshot: bill,
      billRequestedAt: new Date(),
      couponCode: coupon ? coupon.code : null,
      couponPhone: coupon ? session.couponPhone : null,
      $inc: { billVersion: 1 },
    },
    { new: true }
  );
  if (!updated) {
    throw new ApiError(409, "The orders of this table just changed. Please check the orders and try again.");
  }

  return { session: updated, bill, couponProblem };
};

// When a bill is already frozen (bill_requested) and an order gets cancelled by the
// kitchen, the frozen amounts would be wrong. This recalculates and saves them again.
//
// The save works only if billVersion is still what we read. If another cancellation
// happened at the same moment, we simply read again and recalculate, so the LAST
// calculation always sees every cancelled order (no stale total overwrites a newer one).
export const refreshFrozenBill = async (sessionId) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const session = await Session.findById(sessionId);
    if (!session || session.status !== "bill_requested") return;

    const { bill, coupon, couponProblem } = await buildBill(session, session.billSnapshot);

    const updated = await Session.findOneAndUpdate(
      { _id: session._id, status: "bill_requested", billVersion: session.billVersion ?? 0 },
      {
        billSnapshot: bill,
        couponCode: coupon ? coupon.code : null,
        couponPhone: coupon ? session.couponPhone : null,
        $inc: { billVersion: 1 },
      },
      { new: true }
    );
    if (!updated) continue; // something changed while we calculated: try again

    // The amount changed: online payments that were started for the old amount are no longer valid
    if (bill.total !== session.billSnapshot.total) await supersedeOpenOnlinePayments(session._id, bill.total);

    const table = await Table.findById(session.table).select("tableNumber");
    // couponProblem tells the guest and the staff when a coupon was removed from the bill
    emitToSession(session._id, "bill:updated", { billSnapshot: bill, couponCode: updated.couponCode, couponProblem });
    emitToAdmins("bill:updated", {
      sessionId: session._id,
      tableNumber: table ? table.tableNumber : null,
      total: bill.total,
      couponProblem,
    });
    return;
  }

  // All 5 tries lost the race. Do not fail silently: the staff must check this table.
  console.error(`[billing] could not refresh the frozen bill of session ${sessionId}`);
  emitToAdmins("bill:refreshFailed", { sessionId });
};

// Online payments that were started for an OLD bill amount can no longer be applied.
// We mark them "failed" so a new payment can be started for the new amount.
// (If the customer still pays the old one, confirmOnlinePayment flags it for staff review.)
export const supersedeOpenOnlinePayments = async (sessionId, keepAmount = null) => {
  const filter = { session: sessionId, mode: "razorpay", status: "created" };
  // Payments for the NEW amount (keepAmount) are still valid and must not be touched
  if (keepAmount !== null) filter.amount = { $ne: keepAmount };
  await Payment.updateMany(
    filter,
    { status: "failed", note: "The bill changed before this payment was completed" }
  );
};
