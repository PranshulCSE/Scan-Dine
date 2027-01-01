// Customer routes for orders.
// Mounted at /api/orders in app.js

import { Router } from "express";
import { perTableLimiter } from "../middleware/customerLimiter.js";

import { placeOrder, getMyOrder } from "../controllers/orderController.js";
import { protectCustomer } from "../middleware/authCustomer.js";
import { validate } from "../middleware/validate.js";
import { placeOrderSchema } from "../validators/orderValidator.js";

const router = Router();

// One table should not be able to flood the kitchen: 30 orders per 15 minutes PER TABLE
// (counted per table session, because the whole restaurant shares one WiFi / IP address)
const orderLimiter = perTableLimiter({ max: 30, message: "Too many orders in a short time. Please wait a moment." });
const orderReadLimiter = perTableLimiter({ max: 120, message: "Too many requests. Please wait a moment." });

router.use(protectCustomer);

router.post("/", orderLimiter, validate(placeOrderSchema), placeOrder);
router.get("/:id", orderReadLimiter, getMyOrder);

export default router;