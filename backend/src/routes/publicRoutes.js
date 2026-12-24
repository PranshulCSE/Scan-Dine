// Public routes for customers (no login).
// Mounted at /api in app.js

import { Router } from "express";

import { getMenu, getPublicSettings, getTableByToken } from "../controllers/publicController.js";

const router = Router();

router.get("/menu", getMenu);
router.get("/settings/public", getPublicSettings);
router.get("/tables/:qrToken", getTableByToken);

export default router;
