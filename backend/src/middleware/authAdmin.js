// Middleware that protects admin-only routes.
//
//   protectAdmin          -> user must be logged in as an admin
//   restrictTo("owner")   -> user must also have one of the given roles

import { Admin } from "../models/Admin.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { verifyToken } from "../utils/token.js";

// Step 1: check the token and attach the admin to req.admin
export const protectAdmin = asyncHandler(async (req, res, next) => {
  // The frontend sends:  Authorization: Bearer <token>
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    throw new ApiError(401, "Please login to continue");
  }

  const token = header.split(" ")[1];
  const decoded = verifyToken(token); // throws if token is invalid or expired

  // Always check the database, because the admin may have been disabled after login
  const admin = await Admin.findById(decoded.id);
  if (!admin || !admin.isActive) {
    throw new ApiError(401, "This account does not exist or is disabled");
  }

  // The password was changed after this token was made: ask the person to log in again.
  // (iat is in seconds, we allow 1 second of difference so a fresh login right after setting works)
  if (admin.passwordChangedAt && decoded.iat * 1000 < admin.passwordChangedAt.getTime() - 1000) {
    throw new ApiError(401, "Your password was changed. Please login again.");
  }

  req.admin = admin;
  next();
});

// Step 2 (optional): allow only some roles
// Must be used AFTER protectAdmin.
export const restrictTo = (...allowedRoles) => (req, res, next) => {
  if (!allowedRoles.includes(req.admin.role)) {
    return next(new ApiError(403, "You do not have permission to do this"));
  }
  next();
};
