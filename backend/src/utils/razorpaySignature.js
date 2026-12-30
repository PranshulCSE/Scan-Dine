// Razorpay signs everything it sends us with HMAC-SHA256.
// We recompute the signature with OUR secret. If it matches, the message is genuine,
// because nobody else knows the secret. This is what stops a person from faking
// "payment successful" to get free food.

import crypto from "crypto";
import { env } from "../config/env.js";

const hmacHex = (data, secret) => crypto.createHmac("sha256", secret).update(data).digest("hex");

// Compares two hex signatures in constant time (so timing cannot leak the answer)
const signaturesMatch = (expectedHex, givenHex) => {
  // Only a full 64-character hex string is accepted. Buffer.from(..., "hex") silently
  // stops at the first non-hex character, so "validSignature" + "ZZ" would pass without this.
  if (typeof givenHex !== "string" || !/^[0-9a-f]{64}$/i.test(givenHex)) return false;

  const expected = Buffer.from(expectedHex, "hex");
  const given = Buffer.from(givenHex, "hex");

  return given.length === expected.length && crypto.timingSafeEqual(expected, given);
};

// After checkout, the customer's browser sends us 3 values.
// Razorpay's rule:  signature = HMAC_SHA256( order_id + "|" + payment_id , key_secret )
export const isValidCheckoutSignature = ({ orderId, paymentId, signature }) => {
  if (!env.razorpayKeySecret) return false;
  return signaturesMatch(hmacHex(`${orderId}|${paymentId}`, env.razorpayKeySecret), signature);
};

// Webhook rule:  signature = HMAC_SHA256( exact raw request body , webhook_secret )
// It must be the RAW body. If the JSON was parsed and re-written, it would not match.
export const isValidWebhookSignature = (rawBody, signature) => {
  if (!env.razorpayWebhookSecret) return false;
  return signaturesMatch(hmacHex(rawBody, env.razorpayWebhookSecret), signature);
};
