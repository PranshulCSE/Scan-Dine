// Every successful API response has the same shape:
// { success: true, message: "...", data: ... }
// This keeps the frontend code simple and predictable.

export const sendResponse = (res, statusCode, data = null, message = "Success", pagination = null) => {
  const body = {
    success: true,
    message,
    data,
  };
  if (pagination) body.pagination = pagination;
  return res.status(statusCode).json(body);
};
