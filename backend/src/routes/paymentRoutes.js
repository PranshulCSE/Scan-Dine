// Customer routes for online payment.
// Mounted at /api/payments in app.js

import { Router } from "express";
import rateLimit from "express-rate-limit";

import { createRazorpayOrder, verifyRazorpayPayment } from "../controllers/paymentController.js";
import { protectCustomer } from "../middleware/authCustomer.js";
import { validate } from "../middleware/validate.js";
import { verifyPaymentSchema } from "../validators/paymentValidator.js";

const router = Router();

// Generous limit (a whole restaurant can share one WiFi address), mainly stops scripts
const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many payment requests. Please wait a moment." },
});

router.use(protectCustomer, paymentLimiter);

router.post("/razorpay/create", createRazorpayOrder);
router.post("/razorpay/verify", validate(verifyPaymentSchema), verifyRazorpayPayment);

export default router;