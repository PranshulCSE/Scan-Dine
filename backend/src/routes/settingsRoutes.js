// Admin routes for settings.
// Mounted at /api/admin/settings in app.js

import { Router } from "express";

import { getSettings, updateSettings } from "../controllers/settingsController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { updateSettingsSchema } from "../validators/settingsValidator.js";

const router = Router();

router.use(protectAdmin);

router.get("/", restrictTo("owner", "staff"), getSettings);
router.put("/", restrictTo("owner"), validate(updateSettingsSchema), updateSettings);

export default router;