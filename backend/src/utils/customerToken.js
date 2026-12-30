// JWT tokens for CUSTOMERS (people sitting at a table).
//
// Customers do not have accounts. After they enter name + phone, they get a token
// that says "this person belongs to this table session".
//
// We sign it with a DIFFERENT secret than admin tokens. So a customer token can
// never be used on an admin route, and an admin token can never act as a customer.

import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { ApiError } from "./ApiError.js";

const customerSecret = `${env.jwtSecret}:customer`;

export const signCustomerToken = ({ sessionId, name, phone }) => {
  // 12 hours is more than enough for one visit to a restaurant
  return jwt.sign({ sid: String(sessionId), name, phone }, customerSecret, { algorithm: "HS256", expiresIn: "12h" });
};

export const verifyCustomerToken = (token) => {
  try {
    return jwt.verify(token, customerSecret, { algorithms: ["HS256"] });
  } catch {
    // Wrong, tampered or expired token: ask the customer to scan again
    throw new ApiError(401, "Your session has expired. Please scan the QR code on your table again.");
  }
};
