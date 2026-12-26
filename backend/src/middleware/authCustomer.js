// Protects customer routes (cart, orders, bill, payment).
// The customer sends:  Authorization: Bearer <session token>
// After this middleware runs, controllers can use:
//   req.customerSession -> the table session (Mongoose document)
//   req.customer        -> { name, phone } of the person making the request

import { Session } from "../models/Session.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { verifyCustomerToken } from "../utils/customerToken.js";

export const protectCustomer = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    throw new ApiError(401, "Please scan the QR code on your table to start.");
  }

  const decoded = verifyCustomerToken(header.split(" ")[1]);

  // Load the session from the database and make sure this person really belongs to it
  const session = await Session.findById(decoded.sid);
  const isMember = session && session.customers.some((customer) => customer.phone === decoded.phone);

  if (!isMember) {
    throw new ApiError(401, "Your table session was not found. Please scan the QR code again.");
  }

  req.customerSession = session;
  req.customer = { name: decoded.name, phone: decoded.phone };
  next();
});