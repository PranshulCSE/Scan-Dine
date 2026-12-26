// Customer routes for orders.
// Mounted at /api/orders in app.js

import { Router } from "express";
import rateLimit from "express-rate-limit";

import { placeOrder, getMyOrder } from "../controllers/orderController.js";
import { protectCustomer } from "../middleware/authCustomer.js";
import { validate } from "../middleware/validate.js";
import { placeOrderSchema } from "../validators/orderValidator.js";

const router = Router();

// One table should not be able to flood the kitchen: 30 orders per 15 minutes per IP
const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many orders in a short time. Please wait a moment." },
});

router.use(protectCustomer);

router.post("/", orderLimiter, validate(placeOrderSchema), placeOrder);
router.get("/:id", getMyOrder);

export default router;