// Admin APIs for payments that need a human check.
// Example: a customer paid online, but staff marked the same table paid at the counter at
// the same moment. The money must be refunded by hand, so it stays on this list until
// someone writes down what was done.

import { Payment } from "../models/Payment.js";
import { Session } from "../models/Session.js";
import { Table } from "../models/Table.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// GET /api/admin/payments/review
// All payments waiting for a human check, newest first.
export const getPaymentsToReview = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ needsReview: true })
    .select("-razorpaySignature")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  // Add the table number so staff know where the customer sat
  const sessions = await Session.find({ _id: { $in: payments.map((payment) => payment.session) } })
    .select("table billNumber")
    .lean();
  const tables = await Table.find({ _id: { $in: sessions.map((session) => session.table) } })
    .select("tableNumber")
    .lean();

  const sessionById = new Map(sessions.map((session) => [String(session._id), session]));
  const tableNumberById = new Map(tables.map((table) => [String(table._id), table.tableNumber]));

  const data = payments.map((payment) => {
    const session = sessionById.get(String(payment.session));
    return {
      ...payment,
      tableNumber: session ? tableNumberById.get(String(session.table)) ?? null : null,
      billNumber: session ? session.billNumber : null,
    };
  });

  sendResponse(res, 200, data);
});

// PATCH /api/admin/payments/:id/resolve   Body: { note }
// Staff write what they did (for example "refunded on Razorpay"), and it leaves the list.
export const resolvePayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new ApiError(404, "Payment not found");
  if (!payment.needsReview) throw new ApiError(409, "This payment is already resolved.");

  // Keep the old reason and add what was done, so the history is not lost
  payment.note = `${payment.note} | Resolved by ${req.admin.name}: ${req.body.note}`.trim();
  payment.needsReview = false;
  await payment.save();

  sendResponse(res, 200, null, "Marked as resolved");
});