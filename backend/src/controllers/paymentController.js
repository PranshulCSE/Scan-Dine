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

const requireRazorpay = () => {
  if (!isRazorpayConfigured) throw new ApiError(503, "Online payment is not available right now. Please pay at the counter.");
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

  // If the customer already opened checkout for this same amount, reuse that order
  // instead of creating a new one every time they tap "Pay".
  let payment = await Payment.findOne({
    session: session._id,
    mode: "razorpay",
    status: "created",
    amount: total,
  });

  if (!payment) {
    let order;
    try {
      order = await razorpay.orders.create({
        amount: amountPaise,
        currency: "INR",
        receipt: `sd_${session._id}`,
        notes: { sessionId: String(session._id) },
      });
    } catch (error) {
      console.error("Razorpay order creation failed:", error?.error?.description || error.message);
      throw new ApiError(502, "Could not start the online payment. Please try again or pay at the counter.");
    }

    payment = await Payment.create({
      session: session._id,
      mode: "razorpay",
      amount: total,
      status: "created",
      razorpayOrderId: order.id,
    });

    // Tell the staff this table chose online payment (best effort, not important if it fails)
    await Session.updateOne({ _id: session._id }, { payPreference: "online" });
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

  const result = await confirmOnlinePayment({ payment, razorpayPaymentId: paymentId, razorpaySignature: signature });

  if (result.outcome === "needsReview") {
    throw new ApiError(
      409,
      "Your payment was received, but your bill changed meanwhile. Please speak to the staff, they will sort it out."
    );
  }

  const session = result.session;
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