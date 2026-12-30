// Customer routes for online payment.
// Mounted at /api/payments in app.js

import { Router } from "express";
import { perTableLimiter } from "../middleware/customerLimiter.js";

import { createRazorpayOrder, verifyRazorpayPayment } from "../controllers/paymentController.js";
import { protectCustomer } from "../middleware/authCustomer.js";
import { validate } from "../middleware/validate.js";
import { verifyPaymentSchema } from "../validators/paymentValidator.js";

const router = Router();

// 60 payment requests per 15 minutes PER TABLE. Mainly stops scripts.
const paymentLimiter = perTableLimiter({ max: 60, message: "Too many payment requests. Please wait a moment." });

router.use(protectCustomer, paymentLimiter);

router.post("/razorpay/create", createRazorpayOrder);
router.post("/razorpay/verify", validate(verifyPaymentSchema), verifyRazorpayPayment);

export default router;
