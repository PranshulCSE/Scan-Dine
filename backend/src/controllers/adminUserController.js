// Owner-only APIs to manage the people who log in to the dashboard (staff and kitchen accounts).
// Mounted at /api/admin/users (see app.js).

import { Admin } from "../models/Admin.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { disconnectAdmin } from "../socket/index.js";

// Never send the password hash to the browser
const view = (admin) => ({
  id: admin._id,
  name: admin.name,
  email: admin.email,
  role: admin.role,
  isActive: admin.isActive,
  createdAt: admin.createdAt,
});

// The restaurant must always keep at least one working owner, otherwise nobody can manage anything
const assertAnotherOwnerRemains = async (adminId) => {
  const others = await Admin.countDocuments({ _id: { $ne: adminId }, role: "owner", isActive: true });
  if (others === 0) throw new ApiError(400, "There must always be at least one active owner.");
};

// GET /api/admin/users
export const listAdminUsers = asyncHandler(async (req, res) => {
  const admins = await Admin.find().sort({ createdAt: 1 });
  sendResponse(res, 200, admins.map(view));
});

// POST /api/admin/users   Body: { name, email, password, role }
export const createAdminUser = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  if (await Admin.exists({ email })) throw new ApiError(409, "An account with this email already exists");

  const admin = new Admin({ name, email, role });
  await admin.setPassword(password);
  await admin.save();

  sendResponse(res, 201, view(admin), "Account created");
});

// PATCH /api/admin/users/:id   Body: any of { name, role, isActive, password }
export const updateAdminUser = asyncHandler(async (req, res) => {
  const admin = await Admin.findById(req.params.id).select("+passwordHash");
  if (!admin) throw new ApiError(404, "Account not found");

  const { name, role, isActive, password } = req.body;
  const isSelf = String(admin._id) === String(req.admin._id);

  // The owner cannot lock themselves out by mistake
  const losesOwnerPower = (role && role !== "owner") || isActive === false;
  if (admin.role === "owner" && losesOwnerPower) {
    if (isSelf) throw new ApiError(400, "You cannot disable or demote your own account.");
    await assertAnotherOwnerRemains(admin._id);
  }

  const before = {
    role: admin.role,
    isActive: admin.isActive,
    passwordHash: admin.passwordHash,
    passwordChangedAt: admin.passwordChangedAt,
  };

  if (name !== undefined) admin.name = name;
  if (role !== undefined) admin.role = role;
  if (isActive !== undefined) admin.isActive = isActive;
  if (password !== undefined) await admin.setPassword(password); // also logs that person out everywhere
  await admin.save();

  // Checked again AFTER saving: two owners may have disabled/demoted each other at the same moment.
  // If no active owner is left, undo role, active flag, and password change together.
  const wasActiveOwner = before.role === "owner" && before.isActive;
  const isActiveOwnerNow = admin.role === "owner" && admin.isActive;
  if (wasActiveOwner && !isActiveOwnerNow) {
    const owners = await Admin.countDocuments({ role: "owner", isActive: true });
    if (owners === 0) {
      admin.role = before.role;
      admin.isActive = before.isActive;
      admin.passwordHash = before.passwordHash;
      admin.passwordChangedAt = before.passwordChangedAt;
      await admin.save();
      throw new ApiError(400, "There must always be at least one active owner.");
    }
  }

  // Close the live dashboard connections of this account (also on role change so permissions refresh)
  if (isActive === false || (role !== undefined && role !== before.role)) await disconnectAdmin(admin._id);
  else if (password !== undefined) await disconnectAdmin(admin._id, { onlyTokensBefore: Date.now() });

  sendResponse(res, 200, view(admin), "Account updated");
});
