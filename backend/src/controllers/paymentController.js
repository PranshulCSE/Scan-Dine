// Customer APIs for paying online with Razorpay.
//
// Flow:
//  1. POST /create  -> we create a Razorpay order (amount comes from OUR frozen bill)
//  2. The browser opens Razorpay checkout and the customer pays
//  3. POST /verify  -> the browser sends us the proof (signature), we check it and mark the bill paid
//  4. The webhook (webhookController.js) does the same check from Razorpay's server,
//     so the bill is still marked paid even if the customer closes the page after paying.

import { Payment } from "../models/Payment.js";
import { Session } from "../models/Session.js";
import { Settings } from "../models/Settings.js";
import { env } from "../config/env.js";
import { isRazorpayConfigured, razorpay } from "../config/razorpay.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { isValidCheckoutSignature } from "../utils/razorpaySignature.js";
import { confirmOnlinePayment } from "../utils/onlinePayment.js";
import { Table } from "../models/Table.js";
import { emitToAdmins } from "../socket/index.js";

const requireRazorpay = () => {
  if (!isRazorpayConfigured) throw new ApiError(503, "Online payment is not available right now. Please pay at the counter.");
};

// How long a half-made payment record (no Razorpay order id yet) is trusted. Razorpay answers in well
// under a second, so 90 seconds means the first request really crashed. Shorter times could delete a
// record whose Razorpay order is still being created, and cause a duplicate order.
const STALE_PLACEHOLDER_MS = 90 * 1000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Finds the open Razorpay payment of this bill, or makes a new one.
//
// Double-tap safety: we FIRST save a placeholder Payment record, and only then call Razorpay.
// A unique index allows only one open record per session and amount, so when two requests
// arrive together, only one of them can create the placeholder and call Razorpay.
// The other one waits a moment and uses the order the first one made.
const getOrCreatePayment = async (session, total, amountPaise) => {
  const openFilter = { session: session._id, mode: "razorpay", status: "created", amount: total };

  // Up to about 8 seconds (20 x 400 ms) for a slow Razorpay answer to the first tap
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const existing = await Payment.findOne(openFilter);

    if (existing?.razorpayOrderId) return existing;

    if (existing) {
      // Someone else is creating the Razorpay order right now (or crashed doing it)
      if (Date.now() - existing.createdAt.getTime() > STALE_PLACEHOLDER_MS) {
        await Payment.deleteOne({ _id: existing._id, razorpayOrderId: null });
      } else {
        await wait(400);
      }
      continue;
    }

    let placeholder;
    try {
      placeholder = await Payment.create({ session: session._id, mode: "razorpay", amount: total, status: "created" });
    } catch (error) {
      if (error?.code === 11000) continue; // lost the race, loop and use the winner's record
      throw error;
    }

    // Re-check the bill right before calling Razorpay: it may have been changed or paid meanwhile
    const current = await Session.findById(session._id).select("status paymentStatus billSnapshot.total");
    const stillSame =
      current &&
      current.status === "bill_requested" &&
      current.paymentStatus === "unpaid" &&
      Math.abs(current.billSnapshot.total - total) < 0.005;
    if (!stillSame) {
      await Payment.deleteOne({ _id: placeholder._id, razorpayOrderId: null });
      throw new ApiError(409, "Your bill changed just now. Please refresh and try again.");
    }

    try {
      const order = await razorpay.orders.create({
        amount: amountPaise,
        currency: "INR",
        receipt: `sd_${session._id}`,
        notes: { sessionId: String(session._id) },
      });
      // Save the order id only if our placeholder still exists (it may have been removed as stale)
      const saved = await Payment.updateOne({ _id: placeholder._id, razorpayOrderId: null }, { razorpayOrderId: order.id });
      if (saved.matchedCount === 0) {
        console.error("[payment] placeholder removed while Razorpay answered. Orphan order:", order.id);
        throw new ApiError(409, "Your payment is being prepared. Please try again in a moment.");
      }
      placeholder.razorpayOrderId = order.id;
      return placeholder;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      await Payment.deleteOne({ _id: placeholder._id, razorpayOrderId: null }); // free the slot for a retry
      console.error("Razorpay order creation failed:", error?.error?.description || error.message);
      throw new ApiError(502, "Could not start the online payment. Please try again or pay at the counter.");
    }
  }

  throw new ApiError(409, "Your payment is being prepared. Please try again in a moment.");
};

// POST /api/payments/razorpay/create
export const createRazorpayOrder = asyncHandler(async (req, res) => {
  requireRazorpay();
  const session = req.customerSession;

  if (session.status !== "bill_requested" || session.paymentStatus !== "unpaid") {
    throw new ApiError(409, "Please request the bill first.");
  }

  // The amount ALWAYS comes from the frozen bill in our database, never from the phone
  const total = session.billSnapshot.total;
  if (total <= 0) throw new ApiError(400, "There is nothing to pay online. Please ask the staff.");

  const amountPaise = Math.round(total * 100); // Razorpay works in paise (Rs.1 = 100 paise)

  // Reuses the open order of this same amount if the customer already opened checkout
  const payment = await getOrCreatePayment(session, total, amountPaise);

  // Tell the staff this table chose ONLINE payment. Only while the frozen bill is still the same
  // amount, and the staff are told only when it really changed (it was not "online" before).
  const switched = await Session.findOneAndUpdate(
    {
      _id: session._id,
      status: "bill_requested",
      paymentStatus: "unpaid",
      "billSnapshot.total": total,
      payPreference: { $ne: "online" },
    },
    { payPreference: "online" },
    { new: true }
  );
  if (switched) {
    const table = await Table.findById(switched.table).select("tableNumber");
    emitToAdmins("payment:onlineRequested", {
      sessionId: switched._id,
      tableNumber: table ? table.tableNumber : null,
      total,
    });
  }

  const settings = await Settings.getSettings();

  sendResponse(res, 200, {
    keyId: env.razorpayKeyId, // the PUBLIC key id, safe to send to the browser
    orderId: payment.razorpayOrderId,
    amount: amountPaise,
    currency: "INR",
    restaurantName: settings.restaurantName,
    prefill: { name: req.customer.name, contact: req.customer.phone },
  });
});

// POST /api/payments/razorpay/verify
// Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
export const verifyRazorpayPayment = asyncHandler(async (req, res) => {
  requireRazorpay();
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;

  // The order must belong to THIS customer's table session
  const payment = await Payment.findOne({ razorpayOrderId: orderId, session: req.customerSession._id });
  if (!payment) throw new ApiError(404, "Payment not found for your table.");

  if (!isValidCheckoutSignature({ orderId, paymentId, signature })) {
    throw new ApiError(400, "Payment verification failed. If money was deducted, please show this to the staff.");
  }

  // The signature only proves the browser got a payment id. Ask Razorpay itself whether the
  // money was really CAPTURED (an "authorized" payment can still expire and be refunded).
  let remote;
  try {
    remote = await razorpay.payments.fetch(paymentId);
  } catch (error) {
    console.error("Razorpay payment fetch failed:", error?.error?.description || error.message);
    throw new ApiError(502, "Could not confirm your payment yet. If money was deducted, it will be confirmed automatically in a minute.");
  }

  if (remote.order_id !== orderId || remote.currency !== "INR") {
    throw new ApiError(400, "Payment verification failed. If money was deducted, please show this to the staff.");
  }
  if (remote.status !== "captured") {
    // Not captured (yet). The webhook will settle the bill when Razorpay captures it.
    return sendResponse(res, 200, { paid: false }, "Payment received, confirming your bill...");
  }

  const result = await confirmOnlinePayment({
    payment,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
    paidPaise: remote.amount,
  });

  if (result.outcome === "needsReview") {
    throw new ApiError(
      409,
      "Your payment was received, but your bill changed meanwhile. Please speak to the staff, they will sort it out."
    );
  }

  const session = result.session;
  if (!session) throw new ApiError(404, "The table session for this payment no longer exists.");
  sendResponse(
    res,
    200,
    {
      paid: session.paymentStatus === "paid",
      billNumber: session.billNumber,
      total: session.billSnapshot.total,
    },
    session.paymentStatus === "paid" ? "Payment successful. Thank you!" : "Payment received, confirming your bill..."
  );
});
