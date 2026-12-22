// Validates req.body against a Zod schema before the controller runs.
// If the data is wrong, the client gets a 400 error with clear messages.
//
// Usage:  router.post("/login", validate(loginSchema), login);

import { ApiError } from "../utils/ApiError.js";

export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    // Turn Zod issues into simple messages like "email: Invalid email"
    const details = result.error.issues.map((issue) => {
      const field = issue.path.join(".");
      return field ? `${field}: ${issue.message}` : issue.message;
    });
    return next(new ApiError(400, "Validation failed", details));
  }

  // Replace the body with the cleaned data (trimmed, correct types)
  req.body = result.data;
  next();
};