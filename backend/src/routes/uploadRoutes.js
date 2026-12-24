// Admin route for image upload.
// Mounted at /api/admin/upload in app.js

import { Router } from "express";

import { uploadMenuImage } from "../controllers/uploadController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { uploadImage } from "../middleware/upload.js";

const router = Router();

router.post("/", protectAdmin, restrictTo("owner", "staff"), uploadImage, uploadMenuImage);

export default router;
