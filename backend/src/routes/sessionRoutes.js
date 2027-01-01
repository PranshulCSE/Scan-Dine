// Customer routes for the table session.
// Mounted at /api/sessions in app.js

import { Router } from "express";
import rateLimit from "express-rate-limit";

import { startSession, getMySession } from "../controllers/sessionController.js";
import {
  getBill,
  applyCoupon,
  removeCoupon,
  requestBill,
  cancelBill,
  payAtCounter,
} from "../controllers/billController.js";
import { downloadMyBill } from "../controllers/ebillController.js";
import { protectCustomer } from "../middleware/authCustomer.js";
import { validate } from "../middleware/validate.js";
import { startSessionSchema, applyCouponSchema } from "../validators/sessionValidator.js";
import { perTableLimiter } from "../middleware/customerLimiter.js";

const router = Router();

// Limit on starting sessions. The customer has no token yet, so we can only count per IP address.
// Many customers share the restaurant's WiFi (one IP address), so the limit is generous.
const startLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again in a few minutes." },
});

router.post("/start", startLimiter, validate(startSessionSchema), startSession);

// Bill routes: limited per table session too (a stuck or spamming phone cannot hammer the server)
const sessionReadLimiter = perTableLimiter({ max: 120, message: "Too many requests. Please wait a moment." });
const billLimiter = perTableLimiter({ max: 60, message: "Too many bill requests. Please wait a few minutes." });
const couponLimiter = perTableLimiter({ max: 30, message: "Too many coupon attempts. Please wait a few minutes." });
router.get("/me", protectCustomer, sessionReadLimiter, getMySession);

// Bill
router.get("/me/bill", protectCustomer, billLimiter, getBill);
router.get("/me/bill/pdf", protectCustomer, billLimiter, downloadMyBill); // unlocked only after payment
router.post("/me/coupon", protectCustomer, couponLimiter, validate(applyCouponSchema), applyCoupon);
router.delete("/me/coupon", protectCustomer, couponLimiter, removeCoupon);
router.post("/me/request-bill", protectCustomer, billLimiter, requestBill);
router.post("/me/cancel-bill", protectCustomer, billLimiter, cancelBill);
router.post("/me/pay-at-counter", protectCustomer, billLimiter, payAtCounter);

export default router;
