// Admin routes for tables and QR codes.
// Mounted at /api/admin/tables in app.js

import { Router } from "express";

import {
  getTables,
  createTable,
  deleteTable,
  getTableQr,
  downloadAllQrPdf,
  regenerateQr,
} from "../controllers/tableController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { createTableSchema } from "../validators/tableValidator.js";

const router = Router();

router.use(protectAdmin);

// Owner and staff can see tables and QR codes
router.get("/", restrictTo("owner", "staff"), getTables);
// This must stay ABOVE "/:id/qr", otherwise "qr" would be read as an id
router.get("/qr/download-all", restrictTo("owner", "staff"), downloadAllQrPdf);
router.get("/:id/qr", restrictTo("owner", "staff"), getTableQr);

// Only the owner can add, delete or re-generate
router.post("/", restrictTo("owner"), validate(createTableSchema), createTable);
router.delete("/:id", restrictTo("owner"), deleteTable);
router.post("/:id/regenerate-qr", restrictTo("owner"), regenerateQr);

export default router;
