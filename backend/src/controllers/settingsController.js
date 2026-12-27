// Admin APIs for restaurant settings (name, GST, payment rules).
// Changing settings never changes bills that are already frozen, because each
// bill saves its own copy of the amounts.

import { Settings } from "../models/Settings.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// GET /api/admin/settings
export const getSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.getSettings();
  sendResponse(res, 200, settings);
});

// PUT /api/admin/settings
export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.getSettings();

  settings.set(req.body);
  await settings.save();

  sendResponse(res, 200, settings, "Settings saved");
});