// Every successful API response has the same shape:
// { success: true, message: "...", data: ... }
// This keeps the frontend code simple and predictable.

export const sendResponse = (res, statusCode, data = null, message = "Success") => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
};
