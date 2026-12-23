// Admin routes for menu items.
// Mounted at /api/admin/menu-items in app.js

import { Router } from "express";

import {
  getMenuItems,
  createMenuItem,
  updateMenuItem,
  setAvailability,
  deleteMenuItem,
} from "../controllers/menuItemController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import {
  createMenuItemSchema,
  updateMenuItemSchema,
  availabilitySchema,
} from "../validators/menuItemValidator.js";

const router = Router();

router.use(protectAdmin, restrictTo("owner", "staff"));

router.get("/", getMenuItems);
router.post("/", validate(createMenuItemSchema), createMenuItem);
router.put("/:id", validate(updateMenuItemSchema), updateMenuItem);
router.patch("/:id/availability", validate(availabilitySchema), setAvailability);
router.delete("/:id", deleteMenuItem);

export default router;