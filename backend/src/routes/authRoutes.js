// Routes for admin authentication.
// Mounted at /api/admin/auth in app.js

import { Router } from "express";
import rateLimit from "express-rate-limit";

import { login, getMe, changePassword } from "../controllers/authController.js";
import { protectAdmin } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { changePasswordSchema, loginSchema } from "../validators/authValidator.js";

const router = Router();

// Stricter limit on login: only 10 attempts per 15 minutes per IP.
// This makes password guessing (brute force) very slow.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Try again after 15 minutes." },
});

router.post("/login", loginLimiter, validate(loginSchema), login);

// Change-password has its own limit, counted per LOGGED-IN admin (not per IP), so it cannot lock out logins.
const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.admin?._id || req.ip),
  message: { success: false, message: "Too many password changes. Try again after 15 minutes." },
});
router.get("/me", protectAdmin, getMe);
router.post("/change-password", protectAdmin, changePasswordLimiter, validate(changePasswordSchema), changePassword);

export default router;
