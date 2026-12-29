// Razorpay client. If the keys are missing in .env the app still runs,
// only online payment is switched off.

import Razorpay from "razorpay";
import { env } from "./env.js";

export const isRazorpayConfigured = Boolean(env.razorpayKeyId && env.razorpayKeySecret);

export const razorpay = isRazorpayConfigured
  ? new Razorpay({ key_id: env.razorpayKeyId, key_secret: env.razorpayKeySecret })
  : null;