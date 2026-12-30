// Admin routes for reports.
// Mounted at /api/admin/analytics in app.js

import { Router } from "express";

import { getSummary, getTopItems } from "../controllers/analyticsController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";

const router = Router();

// Sales figures are for the owner only
router.use(protectAdmin, restrictTo("owner"));

router.get("/summary", getSummary);
router.get("/top-items", getTopItems);

export default router;