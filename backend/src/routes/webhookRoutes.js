// Routes called by other servers (not by browsers).
// Mounted at /api/webhooks in app.js, BEFORE express.json(), with express.raw().

import { Router } from "express";

import { razorpayWebhook } from "../controllers/webhookController.js";

const router = Router();

router.post("/razorpay", razorpayWebhook);

export default router;