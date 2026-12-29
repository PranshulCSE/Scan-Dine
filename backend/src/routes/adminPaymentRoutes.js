// Admin routes for payments that need checking.
// Mounted at /api/admin/payments in app.js

import { Router } from "express";

import { getPaymentsToReview, resolvePayment } from "../controllers/adminPaymentController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { resolvePaymentSchema } from "../validators/paymentValidator.js";

const router = Router();

router.use(protectAdmin, restrictTo("owner", "staff"));

router.get("/review", getPaymentsToReview);
router.patch("/:id/resolve", validate(resolvePaymentSchema), resolvePayment);

export default router;