// Admin routes for categories.
// Mounted at /api/admin/categories in app.js

import { Router } from "express";

import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from "../controllers/categoryController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { createCategorySchema, updateCategorySchema } from "../validators/categoryValidator.js";

const router = Router();

// Only the owner and staff can manage the menu (kitchen cannot)
router.use(protectAdmin, restrictTo("owner", "staff"));

router.get("/", getCategories);
router.post("/", validate(createCategorySchema), createCategory);
router.put("/:id", validate(updateCategorySchema), updateCategory);
router.delete("/:id", deleteCategory);

export default router;