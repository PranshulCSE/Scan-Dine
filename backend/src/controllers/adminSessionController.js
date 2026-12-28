// Admin APIs to watch table sessions, take counter payments and close tables.
// This is what protects the restaurant from "customer left without paying":
// every unpaid table is listed here, with how long it has been waiting.

import { Session } from "../models/Session.js";
import { Order } from "../models/Order.js";
import { Table } from "../models/Table.js";
import { Payment } from "../models/Payment.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { round2 } from "../utils/money.js";
import { freezeBill } from "../utils/billing.js";
import { settleSession } from "../utils/payment.js";
import { emitToAdmins, emitToSession } from "../socket/index.js";

// A table that asked for the bill and is still unpaid after this many minutes gets a red alert
const OVERDUE_MINUTES = 30;

// What each "?status=" value means
const FILTERS = {
  unpaid: { paymentStatus: "unpaid", status: { $in: ["active", "bill_requested"] } },
  active: { status: "active" },
  bill_requested: { status: "bill_requested" },
  paid: { status: "paid" },
  walkout: { status: "closed", paymentStatus: "unpaid", unpaidAmount: { $gt: 0 } }, // closed with money left unpaid
};

const minutesSince = (date) => (date ? Math.floor((Date.now() - new Date(date).getTime()) / 60000) : null);

// GET /api/admin/sessions?status=unpaid|active|bill_requested|paid|walkout
export const getSessions = asyncHandler(async (req, res) => {
  const key = Object.hasOwn(FILTERS, req.query.status) ? req.query.status : "unpaid";

  // Unpaid: oldest first (they wait the longest). Others: newest first.
  const sessions = await Session.find({ ...FILTERS[key] })
    .sort(key === "unpaid" ? { createdAt: 1 } : { updatedAt: -1 })
    .limit(100)
    .lean();

  const sessionIds = sessions.map((session) => session._id);

  // Running total and order count of every session (cancelled orders excluded), in ONE query
  const totals = await Order.aggregate([
    { $match: { session: { $in: sessionIds }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$session", subtotal: { $sum: "$orderTotal" }, orderCount: { $sum: 1 } } },
  ]);
  const totalsById = new Map(totals.map((row) => [String(row._id), row]));

  const tables = await Table.find({ _id: { $in: sessions.map((session) => session.table) } })
    .select("tableNumber")
    .lean();
  const tableNumberById = new Map(tables.map((table) => [String(table._id), table.tableNumber]));

  const data = sessions.map((session) => {
    const row = totalsById.get(String(session._id));
    const subtotal = row ? round2(row.subtotal) : 0;
    const billTotal = session.billSnapshot?.total || 0;
    const waiting = minutesSince(session.billRequestedAt);

    return {
      id: session._id,
      tableNumber: tableNumberById.get(String(session.table)) ?? null,
      status: session.status,
      paymentStatus: session.paymentStatus,
      payPreference: session.payPreference,
      // staff can see phone numbers (to call a guest if needed)
      customers: session.customers.map((customer) => ({ name: customer.name, phone: customer.phone })),
      orderCount: row ? row.orderCount : 0,
      subtotal,
      // the frozen bill total if there is one, otherwise the running subtotal
      amountDue: billTotal > 0 ? billTotal : subtotal,
      startedAt: session.createdAt,
      billRequestedAt: session.billRequestedAt,
      minutesSinceBillRequested: waiting,
      isOverdue: waiting !== null && waiting >= OVERDUE_MINUTES && session.paymentStatus === "unpaid",
      paidAt: session.paidAt,
      billNumber: session.billNumber,
      closeNote: session.closeNote,
    };
  });

  sendResponse(res, 200, data);
});

// GET /api/admin/sessions/:id
// Full details of one table's visit: guests, every order, the bill and payment attempts.
export const getSessionDetail = asyncHandler(async (req, res) => {
  const session = await Session.findById(req.params.id).lean();
  if (!session) throw new ApiError(404, "Session not found");

  const [table, orders, payments] = await Promise.all([
    Table.findById(session.table).select("tableNumber"),
    Order.find({ session: session._id }).sort({ createdAt: 1 }).lean(),
    Payment.find({ session: session._id }).select("-razorpaySignature").sort({ createdAt: 1 }).lean(),
  ]);

  const subtotal = round2(
    orders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + order.orderTotal, 0)
  );

  sendResponse(res, 200, {
    ...session,
    tableNumber: table ? table.tableNumber : null,
    orders,
    payments,
    subtotal,
  });
});

// POST /api/admin/sessions/:id/mark-paid   Body: { mode: "cash" | "upi" | "card" }
// Staff took the money at the counter. Works for tables that already requested the bill,
// and also for tables that did not (the bill is created on the spot).
export const markPaid = asyncHandler(async (req, res) => {
  let session = await Session.findById(req.params.id);
  if (!session) throw new ApiError(404, "Session not found");

  if (session.paymentStatus === "paid") throw new ApiError(409, "This bill is already paid.");
  if (session.status === "closed") throw new ApiError(409, "This session is closed.");

  // The table never pressed "Request Bill": freeze the bill now, then take payment
  if (session.status === "active") {
    const frozen = await freezeBill(session);
    session = frozen.session;
  }

  const result = await settleSession({ session, mode: req.body.mode, receivedBy: req.admin._id });
  if (!result.claimed) {
    throw new ApiError(409, "This bill was just paid or changed by someone else. Please refresh.");
  }

  sendResponse(
    res,
    200,
    { billNumber: result.session.billNumber, total: result.session.billSnapshot.total, mode: req.body.mode },
    `Payment received. Bill ${result.session.billNumber || ""}`.trim()
  );
});

// POST /api/admin/sessions/:id/close   Body: { note, force }
// Releases the table without payment.
//  - A table with no (chargeable) orders can be closed freely (guests just left).
//  - A table with unpaid orders needs force = true and the OWNER role. The session is kept as a
//    "walkout" record (GET ?status=walkout) so the restaurant knows how much was lost.
export const closeSession = asyncHandler(async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) throw new ApiError(404, "Session not found");

  if (!["active", "bill_requested"].includes(session.status)) {
    throw new ApiError(409, session.status === "paid" ? "This bill is already paid." : "This session is already closed.");
  }

  const orders = await Order.find({ _id: { $in: session.orders } }).select("orderTotal status").lean();
  const unpaidAmount = round2(
    orders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + order.orderTotal, 0)
  );

  if (unpaidAmount > 0) {
    if (!req.body.force) {
      throw new ApiError(
        400,
        `This table has unpaid orders worth ₹${unpaidAmount}. Mark it as paid, or close it with force if the guests left.`
      );
    }
    if (req.admin.role !== "owner") {
      throw new ApiError(403, "Only the owner can close a table that has unpaid orders.");
    }
  }

  const closed = await Session.findOneAndUpdate(
    { _id: session._id, status: session.status, paymentStatus: "unpaid" },
    {
      status: "closed",
      closedAt: new Date(),
      closeNote: req.body.note || (unpaidAmount > 0 ? "Closed without payment" : ""),
      unpaidAmount,
    },
    { new: true }
  );
  if (!closed) throw new ApiError(409, "This session just changed. Please refresh.");

  const table = await Table.findOneAndUpdate(
    { _id: closed.table, currentSession: closed._id },
    { status: "free", currentSession: null },
    { new: true }
  );
  if (table) emitToAdmins("table:statusChanged", { tableId: table._id, tableNumber: table.tableNumber, status: "free" });

  emitToSession(closed._id, "session:statusChanged", { status: "closed" });

  sendResponse(res, 200, { status: closed.status, unpaidAmount }, unpaidAmount > 0 ? "Table closed (recorded as unpaid)" : "Table closed");
});