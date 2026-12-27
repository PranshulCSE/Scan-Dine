// Admin routes for the live orders dashboard.
// Mounted at /api/admin/orders in app.js

import { Router } from "express";

import { getOrders, updateOrderStatus } from "../controllers/kitchenController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { updateOrderStatusSchema } from "../validators/kitchenValidator.js";

const router = Router();

// All three roles work with orders: kitchen cooks, staff serves, owner manages
router.use(protectAdmin, restrictTo("owner", "staff", "kitchen"));

router.get("/", getOrders);
router.patch("/:id/status", validate(updateOrderStatusSchema), updateOrderStatus);

export default router;