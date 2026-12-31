// Admin login and "who am I" APIs.

import { Admin } from "../models/Admin.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { signAdminToken } from "../utils/token.js";
import { disconnectAdmin } from "../socket/index.js";

// Only these fields are sent to the frontend (never the password hash)
const publicAdmin = (admin) => ({
  id: admin._id,
  name: admin.name,
  email: admin.email,
  role: admin.role,
});

// POST /api/admin/auth/login
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // passwordHash is hidden by default, so we ask for it explicitly here
  const admin = await Admin.findOne({ email }).select("+passwordHash");

  // Same message for "no such email" and "wrong password".
  // This way nobody can find out which emails are registered.
  const isPasswordCorrect = admin ? await admin.comparePassword(password) : false;
  if (!admin || !isPasswordCorrect) {
    throw new ApiError(401, "Invalid email or password");
  }

  if (!admin.isActive) {
    throw new ApiError(403, "This account is disabled. Please contact the owner.");
  }

  const token = signAdminToken(admin);

  sendResponse(res, 200, { token, admin: publicAdmin(admin) }, "Login successful");
});

// GET /api/admin/auth/me
// Used by the frontend on page refresh to check if the saved token is still valid.
export const getMe = asyncHandler(async (req, res) => {
  sendResponse(res, 200, { admin: publicAdmin(req.admin) });
});

// POST /api/admin/auth/change-password   Body: { currentPassword, newPassword }
// All older login tokens stop working (see passwordChangedAt), so a stolen token dies too.
export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const admin = await Admin.findById(req.admin._id).select("+passwordHash");
  if (!admin) throw new ApiError(401, "Please login again.");
  if (!(await admin.comparePassword(currentPassword))) {
    throw new ApiError(400, "Your current password is not correct");
  }
  if (currentPassword === newPassword) {
    throw new ApiError(400, "Please choose a password that is different from the old one");
  }

  await admin.setPassword(newPassword);
  await admin.save();
  // Live dashboard connections that still use the old password's tokens are closed
  await disconnectAdmin(admin._id, { onlyTokensBefore: Date.now() });

  // A new token for THIS device, so the person that changed the password stays logged in
  sendResponse(res, 200, { token: signAdminToken(admin) }, "Password changed");
});
