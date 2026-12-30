// Rate limits for customer routes, counted PER TABLE SESSION instead of per IP address.
//
// Everyone in a restaurant shares the same WiFi, so one IP address = the whole restaurant.
// A per-IP limit would block innocent guests during a busy dinner. These routes run after
// protectCustomer, so we know which table session the request belongs to.

import rateLimit from "express-rate-limit";

export const perTableLimiter = ({ max, message }) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    // The key is the session id. (Without a session, e.g. a broken request, fall back to a shared bucket.)
    keyGenerator: (req) => (req.customerSession ? `session:${req.customerSession._id}` : "no-session"),
    message: { success: false, message },
  });
