// Admin / kitchen APIs for the live orders dashboard.

import { Order } from "../models/Order.js";
import { Session } from "../models/Session.js";
import { Table } from "../models/Table.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { emitToSession, emitToAdmins } from "../socket/index.js";
import { refreshFrozenBill } from "../utils/billing.js";

// Which status can move to which. This stops mistakes like "served -> placed".
const ALLOWED_MOVES = {
  placed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["served", "cancelled"],
  served: [], // finished
  cancelled: [], // finished
};

// The shape of an order on the admin dashboard. The customer's phone is included
// here because staff may need to call them (customers never see each other's phone).
export const kitchenOrderView = (order, tableNumber) => ({
  id: order._id,
  session: order.session,
  tableNumber,
  status: order.status,
  items: order.items,
  orderTotal: order.orderTotal,
  placedBy: order.placedBy,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});

// GET /api/admin/orders?status=placed,preparing
// Default: all orders that are still "live" (not served / cancelled).
export const getOrders = asyncHandler(async (req, res) => {
  const allStatuses = ["placed", "preparing", "ready", "served", "cancelled"];

  // ?status=placed,preparing  ->  ["placed", "preparing"]
  const requested = String(req.query.status || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => allStatuses.includes(s));
  const statuses = requested.length > 0 ? requested : ["placed", "preparing", "ready"];

  // Live orders: oldest first, because the kitchen should cook in the order they came.
  // History (served / cancelled): NEWEST first, otherwise the 200 oldest orders ever would show.
  // If ANY requested status is history, show newest first (mixing live and history used to return the oldest)
  const isHistory = statuses.some((status) => ["served", "cancelled"].includes(status));
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), 200);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const filter = { status: { $in: statuses } };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: isHistory ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  // Add the table number to each order (one query for all tables)
  const tables = await Table.find({ _id: { $in: orders.map((order) => order.table) } })
    .select("tableNumber")
    .lean();
  const tableNumberById = new Map(tables.map((table) => [String(table._id), table.tableNumber]));

  const data = orders.map((order) => kitchenOrderView(order, tableNumberById.get(String(order.table)) ?? null));
  sendResponse(res, 200, data, "Success", {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
});

// PATCH /api/admin/orders/:id/status
// Body: { status: "preparing" | "ready" | "served" | "cancelled" }
export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status: newStatus } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) throw new ApiError(404, "Order not found");

  if (!ALLOWED_MOVES[order.status].includes(newStatus)) {
    throw new ApiError(400, `An order that is "${order.status}" cannot be changed to "${newStatus}".`);
  }

  // An order cannot be cancelled after its table has paid or been closed: the bill and the
  // e-bill are already final, and a cancel would make them disagree with the order list.
  if (newStatus === "cancelled") {
    const session = await Session.findById(order.session).select("status");
    if (session && ["paid", "closed"].includes(session.status)) {
      throw new ApiError(409, "This table has already paid or been closed, so its orders can no longer be cancelled.");
    }
  }

  // A cancel first bumps the session's billVersion, but ONLY while the table is still open.
  // A bill being paid or frozen at this moment sees the new version and refuses to save an old total.
  // (Doing it before the order update closes the window where a bill could be saved without it.)
  if (newStatus === "cancelled") {
    const bumped = await Session.updateOne(
      { _id: order.session, status: { $in: ["active", "bill_requested"] } },
      { $inc: { billVersion: 1 } }
    );
    if (bumped.matchedCount === 0) {
      throw new ApiError(409, "This table has already paid or been closed, so its orders can no longer be cancelled.");
    }
  }

  // Update only if the status is still what we just read. If another staff member
  // changed it a moment ago, this does nothing instead of overwriting their change.
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { status: newStatus },
    { new: true }
  );
  if (!updated) {
    throw new ApiError(409, "This order was just updated by someone else. Please refresh.");
  }

  // Re-check right after cancelling: if the table was paid or closed between the billVersion
  // bump and the order update, undo the cancel so the paid bill and order list stay consistent.
  if (newStatus === "cancelled") {
    const stillOpen = await Session.exists({ _id: updated.session, status: { $in: ["active", "bill_requested"] } });
    if (!stillOpen) {
      await Order.updateOne({ _id: updated._id, status: "cancelled" }, { status: order.status });
      throw new ApiError(409, "This table has already paid or been closed, so its orders can no longer be cancelled.");
    }
  }

  const table = await Table.findById(updated.table).select("tableNumber");
  const view = kitchenOrderView(updated, table ? table.tableNumber : null);

  // Tell the customers at that table, and every admin dashboard (so all screens stay in sync)
  emitToSession(updated.session, "order:statusChanged", { orderId: updated._id, status: updated.status });
  emitToAdmins("order:statusChanged", view);

  // A cancelled order must not stay in a bill: recalculate the frozen bill (if there is one)
  if (newStatus === "cancelled") await refreshFrozenBill(updated.session);

  sendResponse(res, 200, view, `Order marked as ${newStatus}`);
});
