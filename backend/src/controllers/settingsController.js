// Admin APIs for restaurant settings (name, GST, payment rules).
// Changing settings never changes bills that are already frozen, because each
// bill saves its own copy of the amounts.

import { Settings } from "../models/Settings.js";
import { isRazorpayConfigured } from "../config/razorpay.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// GET /api/admin/settings
export const getSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.getSettings();
  sendResponse(res, 200, settings);
});

// PUT /api/admin/settings
export const updateSettings = asyncHandler(async (req, res) => {
  // "Online payment mandatory" would lock customers out of paying if Razorpay is not set up
  if (req.body.payOnlineMandatory === true && !isRazorpayConfigured) {
    throw new ApiError(400, "Add your Razorpay keys on the server first, then turn on mandatory online payment.");
  }

  const settings = await Settings.getSettings();

  settings.set(req.body);
  await settings.save();

  sendResponse(res, 200, settings, "Settings saved");
});