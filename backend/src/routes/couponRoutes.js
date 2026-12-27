// Admin routes for coupons.
// Mounted at /api/admin/coupons in app.js

import { Router } from "express";

import { getCoupons, createCoupon, updateCoupon, toggleCoupon } from "../controllers/couponController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { createCouponSchema, updateCouponSchema } from "../validators/couponValidator.js";

const router = Router();

router.use(protectAdmin);

// Staff can see coupons (to tell customers), but only the owner can change them,
// because coupons are discounts, which means money.
router.get("/", restrictTo("owner", "staff"), getCoupons);
router.post("/", restrictTo("owner"), validate(createCouponSchema), createCoupon);
router.put("/:id", restrictTo("owner"), validate(updateCouponSchema), updateCoupon);
router.patch("/:id/toggle", restrictTo("owner"), toggleCoupon);

export default router;