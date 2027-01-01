// Builds the session data that is safe to send to a customer's phone.
//
// Privacy: other guests' phone numbers are NEVER included. A customer only sees
// the names of the people sharing the table.

import { Table } from "../models/Table.js";
import { Order } from "../models/Order.js";
import { round2 } from "./money.js";

export const getSessionView = async (session) => {
  // Fetch the table and all orders of this session at the same time
  const [table, orders] = await Promise.all([
    Table.findById(session.table).select("tableNumber"),
    Order.find({ _id: { $in: session.orders || [] } })
      .select("items status orderTotal placedBy.name createdAt")
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  // Cancelled orders are not charged
  const runningSubtotal = round2(
    orders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + order.orderTotal, 0)
  );

  return {
    id: session._id,
    tableNumber: table ? table.tableNumber : null,
    status: session.status,
    paymentStatus: session.paymentStatus,
    paymentMode: session.paymentMode,
    payPreference: session.payPreference,
    billNumber: session.billNumber,
    paidAt: session.paidAt,
    customers: session.customers.map((customer) => ({ name: customer.name })),
    orders,
    runningSubtotal,
    couponCode: session.couponCode,
    billSnapshot: session.billSnapshot,
  };
};