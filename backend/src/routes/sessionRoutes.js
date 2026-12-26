// Customer routes for the table session.
// Mounted at /api/sessions in app.js

import { Router } from "express";
import rateLimit from "express-rate-limit";

import { startSession, getMySession } from "../controllers/sessionController.js";
import { protectCustomer } from "../middleware/authCustomer.js";
import { validate } from "../middleware/validate.js";
import { startSessionSchema } from "../validators/sessionValidator.js";

const router = Router();

// Limit on starting sessions. We keep it generous (60 per 15 minutes per IP),
// because many customers can share the restaurant's WiFi, which means one IP address.
const startLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again in a few minutes." },
});

router.post("/start", startLimiter, validate(startSessionSchema), startSession);
router.get("/me", protectCustomer, getMySession);

export default router;