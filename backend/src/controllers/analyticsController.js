// Owner reports: sales summary and top selling dishes.
//
// Rule used everywhere: a sale counts on the day the bill was PAID, and only PAID bills
// are counted. Unpaid, cancelled or walked-out tables never inflate the sales numbers.
//
// The numbers are added up here in JavaScript (not in a database pipeline) on purpose:
// a single restaurant has a few hundred bills a day, which is tiny, and plain code
// is much easier to read and to test.

import { Session } from "../models/Session.js";
import { Order } from "../models/Order.js";
import { Payment } from "../models/Payment.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { round2 } from "../utils/money.js";
import { istDay, istHour, listDays, parseDateRange } from "../utils/dateRange.js";

const sum = (list, pick) => round2(list.reduce((total, item) => total + pick(item), 0));

// All bills paid inside the date range
const getPaidSessions = (range) =>
  Session.find({ status: "paid", paidAt: { $gte: range.start, $lte: range.end } })
    .select("billSnapshot paymentMode paidAt couponCode orders")
    .lean();

// GET /api/admin/analytics/summary?from=2026-12-01&to=2026-12-22   (default: today)
export const getSummary = asyncHandler(async (req, res) => {
  const range = parseDateRange(req.query);

  const sessions = await getPaidSessions(range);
  const sessionIds = sessions.map((session) => session._id);
  const orderIds = sessions.flatMap((session) => session.orders || []);

  // The orders of those bills (using session.orders, same source as billing and bill PDFs)
  const orders = orderIds.length
    ? await Order.find({ _id: { $in: orderIds }, status: { $ne: "cancelled" } })
        .select("createdAt items")
        .lean()
    : [];

  // How counter payments were taken (cash / upi / card)
  const counterPayments = await Payment.find({
    session: { $in: sessionIds },
    status: "success",
    mode: { $in: ["cash", "upi", "card"] },
  })
    .select("mode amount")
    .lean();

  // Bills that were closed with money left unpaid (guests who left)
  const walkouts = await Session.find({
    status: "closed",
    paymentStatus: "unpaid",
    unpaidAmount: { $gt: 0 },
    closedAt: { $gte: range.start, $lte: range.end },
  })
    .select("unpaidAmount")
    .lean();

  const openTables = await Session.countDocuments({
    paymentStatus: "unpaid",
    status: { $in: ["active", "bill_requested"] },
    $or: [{ "customers.0": { $exists: true } }, { createdAt: { $gte: new Date(Date.now() - 60 * 1000) } }],
  });

  // ----- Totals -----
  const revenue = sum(sessions, (s) => s.billSnapshot.total);
  const totals = {
    revenue,
    bills: sessions.length,
    averageBill: sessions.length ? round2(revenue / sessions.length) : 0,
    subtotal: sum(sessions, (s) => s.billSnapshot.subtotal),
    discount: sum(sessions, (s) => s.billSnapshot.discount),
    gst: sum(sessions, (s) => s.billSnapshot.gstAmount),
    couponBills: sessions.filter((s) => s.couponCode).length,
    orders: orders.length,
    itemsSold: orders.reduce((count, order) => count + order.items.reduce((n, item) => n + item.qty, 0), 0),
  };

  // ----- Payment split: online vs cash vs upi vs card -----
  const paymentSplit = {
    online: { bills: 0, amount: 0 },
    cash: { bills: 0, amount: 0 },
    upi: { bills: 0, amount: 0 },
    card: { bills: 0, amount: 0 },
  };
  for (const session of sessions.filter((s) => s.paymentMode === "razorpay")) {
    paymentSplit.online.bills += 1;
    paymentSplit.online.amount = round2(paymentSplit.online.amount + session.billSnapshot.total);
  }
  for (const payment of counterPayments) {
    paymentSplit[payment.mode].bills += 1;
    paymentSplit[payment.mode].amount = round2(paymentSplit[payment.mode].amount + payment.amount);
  }

  // ----- Sales per day (days without sales are included as 0) -----
  const dailyMap = new Map(listDays(range.from, range.days).map((day) => [day, { date: day, revenue: 0, bills: 0 }]));
  for (const session of sessions) {
    const row = dailyMap.get(istDay(session.paidAt));
    if (row) {
      row.revenue = round2(row.revenue + session.billSnapshot.total);
      row.bills += 1;
    }
  }

  // ----- Busy hours: how many orders came in each hour of the day (IST) -----
  // Busy hours count each order in the hour it was PLACED (Indian time), for the bills paid in
  // the chosen dates. An order placed at 11:50 pm and paid at 12:15 am therefore shows under 11 pm
  // of the day the bill was paid. For a restaurant that closes before midnight this never matters.
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  for (const order of orders) hourly[istHour(order.createdAt)].orders += 1;

  sendResponse(res, 200, {
    range: { from: range.from, to: range.to, days: range.days },
    totals,
    paymentSplit,
    daily: [...dailyMap.values()],
    hourly,
    walkouts: { count: walkouts.length, amount: sum(walkouts, (s) => s.unpaidAmount) },
    openTables, // tables that are unpaid RIGHT NOW (not limited to the date range)
  });
});

// GET /api/admin/analytics/top-items?from=&to=&limit=10&sortBy=qty|revenue
export const getTopItems = asyncHandler(async (req, res) => {
  const range = parseDateRange(req.query);
  // ?limit=0 means "nothing", which makes no sense, so values are clamped to 1..50.
  // Only a missing or non-numeric value falls back to 10.
  const requestedLimit = parseInt(req.query.limit, 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 50) : 10;
  const sortBy = req.query.sortBy === "revenue" ? "revenue" : "qty";

  const sessions = await getPaidSessions(range);
  const orderIds = sessions.flatMap((session) => session.orders || []);
  const orders = orderIds.length
    ? await Order.find({ _id: { $in: orderIds }, status: { $ne: "cancelled" } })
        .select("items createdAt")
        .sort({ createdAt: -1 }) // newest first: the name and veg label come from the latest order
        .lean()
    : [];

  // Add up every dish across all orders
  const dishes = new Map();
  for (const order of orders) {
    for (const item of order.items) {
      const key = String(item.menuItem);
      const dish = dishes.get(key) || { menuItem: item.menuItem, name: item.name, isVeg: item.isVeg, qty: 0, revenue: 0 };
      dish.qty += item.qty;
      dish.revenue = round2(dish.revenue + item.price * item.qty);
      dishes.set(key, dish);
    }
  }

  const top = [...dishes.values()]
    .sort((a, b) => b[sortBy] - a[sortBy] || b.qty - a.qty || a.name.localeCompare(b.name))
    .slice(0, limit);

  sendResponse(res, 200, { range: { from: range.from, to: range.to }, sortBy, items: top });
});
