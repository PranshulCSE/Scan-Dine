// Central place for all errors. Whatever goes wrong in the app ends up here,
// and the client always gets the same error format:
// { success: false, message: "...", details: ... }

import { ApiError } from "../utils/ApiError.js";
import { isProduction } from "../config/env.js";

// Runs when no route matched the request (404)
export const notFound = (req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

// Runs for every error passed to next(error)
// Express recognises error middleware by its 4 arguments, so keep "next".
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Something went wrong";
  let details = err.details || null;

  // Mongoose: a required field is missing or a value is invalid
  if (err.name === "ValidationError" && err.errors) {
    statusCode = 400;
    message = "Validation failed";
    details = Object.values(err.errors).map((e) => e.message);
  }

  // Mongoose: invalid ObjectId in the URL (e.g. /menu-items/abc)
  if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }

  // MongoDB: duplicate value in a unique field (e.g. same coupon code twice)
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || "field";
    message = `${field} already exists`;
  }

  // Multer: file upload problems (for example, the image is too big)
  if (err.name === "MulterError") {
    statusCode = 400;
    message = err.code === "LIMIT_FILE_SIZE" ? "Image is too large (maximum 3 MB)" : err.message;
  }

  // JWT: token is wrong or expired
  if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid token. Please login again.";
  }
  if (err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Token expired. Please login again.";
  }

  // Unknown errors (real bugs) should not leak internal details in production
  if (statusCode === 500 && isProduction) {
    message = "Internal server error";
    details = null;
  }

  if (statusCode === 500) {
    console.error("Server error:", err);
  }

  const body = { success: false, message };
  if (details) body.details = details;

  res.status(statusCode).json(body);
};