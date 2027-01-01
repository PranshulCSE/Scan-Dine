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

// GET /api/admin/payments/review?page=1&limit=100
// All payments waiting for a human check, newest first.
export const getPaymentsToReview = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

  const [payments, total] = await Promise.all([
    Payment.find({ needsReview: true })
      .select("-razorpaySignature")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments({ needsReview: true }),
  ]);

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

  sendResponse(res, 200, data, "Success", {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
});

// PATCH /api/admin/payments/:id/resolve   Body: { note }
// Staff write what they did (for example "refunded on Razorpay"), and it leaves the list.
export const resolvePayment = asyncHandler(async (req, res) => {
  // One atomic update: it works only while the payment still needs a check, so two staff members
  // resolving it at the same moment do not overwrite each other's note.
  const resolved = await Payment.findOneAndUpdate(
    { _id: req.params.id, needsReview: true },
    [
      {
        $set: {
          needsReview: false,
          // $literal prevents names/notes starting with "$" from being read as MongoDB field paths
          note: {
            $trim: {
              input: {
                $concat: ["$note", " | Resolved by ", { $literal: req.admin.name }, ": ", { $literal: req.body.note }],
              },
            },
          },
        },
      },
    ],
    { new: true }
  );
  if (!resolved) {
    const exists = await Payment.exists({ _id: req.params.id });
    if (!exists) throw new ApiError(404, "Payment not found");
    throw new ApiError(409, "This payment is already resolved.");
  }

  sendResponse(res, 200, null, "Marked as resolved");
});
