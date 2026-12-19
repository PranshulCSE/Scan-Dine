
// Express 4 does not catch errors from async functions by itself.
// This small wrapper sends any error to our error middleware,
// so we do not need try/catch in every controller.
//
// Usage:  router.get("/", asyncHandler(async (req, res) => { ... }));

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
