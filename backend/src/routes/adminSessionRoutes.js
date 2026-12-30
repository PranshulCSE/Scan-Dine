// Admin routes for table sessions and counter payments.
// Mounted at /api/admin/sessions in app.js

import { Router } from "express";

import { getSessions, getSessionDetail, markPaid, closeSession } from "../controllers/adminSessionController.js";
import { downloadBillForAdmin } from "../controllers/ebillController.js";
import { protectAdmin, restrictTo } from "../middleware/authAdmin.js";
import { validate } from "../middleware/validate.js";
import { markPaidSchema, closeSessionSchema } from "../validators/adminSessionValidator.js";

const router = Router();

// Money handling is for owner and staff only (not kitchen)
router.use(protectAdmin, restrictTo("owner", "staff"));

router.get("/", getSessions);
router.get("/:id", getSessionDetail);
router.get("/:id/bill/pdf", downloadBillForAdmin);
router.post("/:id/mark-paid", validate(markPaidSchema), markPaid);
router.post("/:id/close", validate(closeSessionSchema), closeSession);

export default router;