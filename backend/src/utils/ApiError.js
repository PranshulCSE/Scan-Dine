// A custom error class for errors we throw on purpose
// (wrong password, item not found, invalid coupon, etc.).
//
// Usage:  throw new ApiError(404, "Menu item not found");

export class ApiError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode; // HTTP status code, e.g. 400, 401, 404
    this.details = details; // optional extra info (like validation errors)
    this.isOperational = true; // marks it as an expected error, not a bug
  }
}
