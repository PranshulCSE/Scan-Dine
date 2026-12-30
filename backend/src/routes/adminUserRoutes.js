// Owner-only account management. Mounted at /api/admin/users in app.js

import { Router } from "express";

import { createAdminUser, listAdminUsers, updateAdminUser } from "../controllers/adminUserController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { createAdminUserSchema, updateAdminUserSchema } from "../validators/authValidator.js";

const router = Router();

router.use(protectAdmin, restrictTo("owner"));

router.get("/", listAdminUsers);
router.post("/", validate(createAdminUserSchema), createAdminUser);
router.patch("/:id", validate(updateAdminUserSchema), updateAdminUser);

export default router;
