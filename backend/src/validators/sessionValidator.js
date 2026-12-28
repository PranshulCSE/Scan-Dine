// Validation rules for the customer session APIs.

import { z } from "zod";

// Accepts "98765 43210", "+91 98765 43210", "098765 43210" and cleans it to 10 digits.
const phoneSchema = z
  .string({ required_error: "Phone number is required" })
  .trim()
  .transform((value) => {
    let digits = value.replace(/\D/g, ""); // keep only numbers
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    return digits;
  })
  .refine((digits) => /^[6-9]\d{9}$/.test(digits), "Enter a valid 10-digit mobile number");

export const applyCouponSchema = z.object({
  code: z
    .string({ required_error: "Please enter a coupon code" })
    .trim()
    .toUpperCase()
    .min(1, "Please enter a coupon code")
    .max(20, "Coupon code is too long"),
});

export const startSessionSchema = z.object({
  qrToken: z.string({ required_error: "QR token is required" }).trim().min(1, "QR token is required").max(64),
  name: z.string({ required_error: "Please enter your name" }).trim().min(2, "Please enter your name").max(50, "Name is too long"),
  phone: phoneSchema,
});