// Helpers to create and verify JWT tokens for admins.

import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

// Creates a token that stays valid for JWT_EXPIRES_IN (default 7 days).
// We store only the admin id and role inside it. Never put passwords in a token.
export const signAdminToken = (admin) => {
  return jwt.sign({ id: admin._id, role: admin.role }, env.jwtSecret, {
    algorithm: "HS256",
    expiresIn: env.jwtExpiresIn,
  });
};

// Returns the data inside the token, or throws if it is invalid / expired.
// (our error handler converts that into a nice 401 response)
export const verifyToken = (token) => {
  return jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
};
