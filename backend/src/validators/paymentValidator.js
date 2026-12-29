// Validation rules for the payment APIs.

import { z } from "zod";

const idString = (label) =>
  z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(100, `${label} is too long`);

// The 3 values Razorpay checkout gives the browser after a successful payment
export const verifyPaymentSchema = z.object({
  razorpay_order_id: idString("Order id"),
  razorpay_payment_id: idString("Payment id"),
  razorpay_signature: idString("Signature"),
});

// Staff note when they finish checking a flagged payment
export const resolvePaymentSchema = z.object({
  note: z.string().trim().min(3, "Please write what you did (for example: refunded)").max(200),
});