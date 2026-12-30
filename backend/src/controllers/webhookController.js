// Razorpay webhook: Razorpay's SERVER calls this when a payment succeeds.
// This is the safety net for "customer paid, then closed the page / lost network".
//
// IMPORTANT: this route receives the RAW body (a Buffer), see app.js.
// We need the exact original bytes to check the signature.

import { Payment } from "../models/Payment.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isValidWebhookSignature } from "../utils/razorpaySignature.js";
import { confirmOnlinePayment } from "../utils/onlinePayment.js";
import { env } from "../config/env.js";

// Only these events mean "money received"
const PAID_EVENTS = ["payment.captured", "order.paid"];

// POST /api/webhooks/razorpay
export const razorpayWebhook = asyncHandler(async (req, res) => {
  if (!env.razorpayWebhookSecret) {
    return res.status(503).json({ success: false, message: "Webhook is not configured" });
  }

  const rawBody = req.body;
  if (!Buffer.isBuffer(rawBody)) {
    return res.status(400).json({ success: false, message: "Expected a JSON body" });
  }

  // 1. Is this really from Razorpay?
  if (!isValidWebhookSignature(rawBody, req.headers["x-razorpay-signature"])) {
    return res.status(400).json({ success: false, message: "Invalid signature" });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ success: false, message: "Invalid JSON" });
  }

  // 2. Events we do not care about: say "OK" so Razorpay does not keep retrying
  const entity = event?.payload?.payment?.entity;
  if (!PAID_EVENTS.includes(event?.event) || !entity) {
    return res.status(200).json({ success: true, message: "Ignored" });
  }

  // Only a CAPTURED rupee payment with an order id is real money for us.
  // (Without the order id check, findOne({ razorpayOrderId: undefined }) could match counter payments.)
  const hasOrderId = typeof entity.order_id === "string" && entity.order_id.length > 0;
  if (!hasOrderId || typeof entity.id !== "string" || entity.currency !== "INR" || entity.status !== "captured") {
    return res.status(200).json({ success: true, message: "Ignored" });
  }

  // 3. Find our payment record by the Razorpay order id.
  //    Not found = a payment that is not ours (same Razorpay account used elsewhere): ignore it.
  const payment = await Payment.findOne({ razorpayOrderId: entity.order_id });
  if (!payment) {
    return res.status(200).json({ success: true, message: "Unknown order, ignored" });
  }

  // 4. Mark the bill paid. If something unexpected throws, the error handler sends 500
  //    and Razorpay will retry later, which is exactly what we want.
  try {
    await confirmOnlinePayment({ payment, razorpayPaymentId: entity.id, paidPaise: entity.amount });
  } catch (error) {
    // 11000 = this Razorpay payment id is already saved. Nothing more to do, and answering
    // with an error would make Razorpay retry the same webhook again and again.
    if (error?.code === 11000) {
      console.error("[webhook] duplicate payment id ignored:", entity.id);
      return res.status(200).json({ success: true, message: "Duplicate, ignored" });
    }
    throw error;
  }

  res.status(200).json({ success: true, message: "Processed" });
});
