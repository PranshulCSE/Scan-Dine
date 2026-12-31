// Customer APIs for placing and tracking orders.

import mongoose from "mongoose";
import { Order } from "../models/Order.js";
import { Session } from "../models/Session.js";
import { MenuItem } from "../models/MenuItem.js";
import { Category } from "../models/Category.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { round2 } from "../utils/money.js";
import { Table } from "../models/Table.js";
import { emitToAdmins, emitToSession } from "../socket/index.js";
import { kitchenOrderView } from "./kitchenController.js";

// The order data we send back to the customer (no phone numbers)
const orderView = (order) => ({
  id: order._id,
  status: order.status,
  items: order.items,
  orderTotal: order.orderTotal,
  placedBy: order.placedBy?.name,
  createdAt: order.createdAt,
});

// POST /api/orders
// Body: { items: [{ menuItemId, qty, note }], clientRequestId }
export const placeOrder = asyncHandler(async (req, res) => {
  const session = req.customerSession;
  const guest = req.customer;
  const { items, clientRequestId } = req.body;

  // Looks for an order made by this exact request earlier (double tap, or a retry).
  // It counts only if the order is really LINKED to the session. An order that is being
  // rolled back right now is linked no more, so it is never returned by mistake.
  const findPlacedOrder = async () => {
    if (!clientRequestId) return null;
    const existing = await Order.findOne({ session: session._id, clientRequestId });
    if (!existing) return null;
    const isLinked = await Session.exists({ _id: session._id, orders: existing._id });
    return isLinked ? existing : null;
  };

  // 1. Double-tap protection: if this exact request was already processed, return that order
  const alreadyPlaced = await findPlacedOrder();
  if (alreadyPlaced) {
    // The first copy may still be rolled back if the bill was requested meanwhile. So we say "placed"
    // only while the table is open; otherwise the guest is asked to check My Table.
    const stillOpen = await Session.exists({ _id: session._id, status: "active" });
    if (!stillOpen) throw new ApiError(409, "The bill has been requested. Please check My Table.");
    return sendResponse(res, 200, orderView(alreadyPlaced), "Order already placed");
  }

  // 2. Orders are allowed only while the session is "active"
  if (session.status !== "active") {
    throw new ApiError(
      409,
      session.status === "bill_requested"
        ? "The bill has been requested. Cancel the bill request if you want to order more."
        : "This table session is finished. Please scan the QR code again."
    );
  }

  // The same dish on several lines still counts as one dish: max 20 in total per order
  const qtyByDish = new Map();
  for (const line of items) {
    const qty = (qtyByDish.get(line.menuItemId) || 0) + line.qty;
    if (qty > 20) throw new ApiError(400, "Maximum 20 of one item per order. Please lower the quantity.");
    qtyByDish.set(line.menuItemId, qty);
  }

  // 3. Load the dishes from the database (we trust the database, not the phone)
  const ids = [...new Set(items.map((line) => line.menuItemId))];
  const dishes = await MenuItem.find({ _id: { $in: ids } }).lean();
  const dishById = new Map(dishes.map((dish) => [String(dish._id), dish]));

  // Dishes of hidden categories cannot be ordered either
  const categoryIds = [...new Set(dishes.map((dish) => String(dish.category)))];
  const activeCategories = await Category.find({ _id: { $in: categoryIds }, isActive: true })
    .select("_id")
    .lean();
  const activeCategoryIds = new Set(activeCategories.map((category) => String(category._id)));

  // 4. Build the order lines with a snapshot of name and price
  const orderItems = items.map((line) => {
    const dish = dishById.get(line.menuItemId);

    if (!dish) {
      throw new ApiError(400, "One of the items is no longer on the menu. Please refresh the menu.");
    }
    if (!dish.isAvailable || !activeCategoryIds.has(String(dish.category))) {
      throw new ApiError(400, `${dish.name} is not available right now. Please remove it from your cart.`);
    }

    return {
      menuItem: dish._id,
      name: dish.name,
      price: dish.price, // always from the database
      isVeg: dish.isVeg,
      qty: line.qty,
      note: line.note || "",
    };
  });

  const orderTotal = round2(orderItems.reduce((sum, line) => sum + line.price * line.qty, 0));

  // 5. Save the order in 3 small steps. The order always becomes part of the session FIRST,
  // so there can never be a cooked order that is missing from the bill:
  //    a) link the order id to the session (only while the session is "active")
  //    b) create the order itself
  //    c) check once more that the bill was not requested in between
  // billVersion goes up in (a) and (c). A bill that is being frozen at the same moment
  // notices this and refuses to freeze with an outdated list of orders.
  const orderId = new mongoose.Types.ObjectId();
  const unlink = () => Session.updateOne({ _id: session._id }, { $pull: { orders: orderId } });

  // a) If the customer's family member pressed "Request Bill" a moment ago, this fails,
  //    and nothing was created yet.
  const linked = await Session.findOneAndUpdate(
    { _id: session._id, status: "active" },
    { $push: { orders: orderId }, $inc: { billVersion: 1 } }
  );
  if (!linked) throw new ApiError(409, "The bill was just requested, so this order was not placed.");

  // b)
  let order;
  try {
    order = await Order.create({
      _id: orderId,
      session: session._id,
      table: session.table,
      placedBy: { name: guest.name, phone: guest.phone },
      items: orderItems,
      orderTotal,
      clientRequestId: clientRequestId || null,
    });
  } catch (error) {
    await unlink();
    // Two identical requests arrived at the same moment: the unique index stopped the second one.
    if (error.code === 11000 && clientRequestId) {
      const existing = await findPlacedOrder();
      if (existing) return sendResponse(res, 200, orderView(existing), "Order already placed");
      throw new ApiError(409, "Your order is being placed. Please check My Table in a moment.");
    }
    throw error;
  }

  // c)
  const stillOpen = await Session.findOneAndUpdate({ _id: session._id, status: "active" }, { $inc: { billVersion: 1 } });
  if (!stillOpen) {
    await unlink(); // unlink first, so a repeated request cannot find this order any more
    await Order.deleteOne({ _id: order._id });
    throw new ApiError(409, "The bill was just requested, so this order was not placed.");
  }

  // 7. Tell the kitchen dashboard instantly (the dashboard plays a sound on this event).
  // If the notification fails for any reason, the order is still saved,
  // so we never fail the customer's request because of it.
  try {
    const table = await Table.findById(session.table).select("tableNumber");
    emitToAdmins("order:new", kitchenOrderView(order, table ? table.tableNumber : null));
  } catch (error) {
    console.error("Could not notify kitchen:", error.message);
  }

  // Other guests at the same table see the new order on their phones without refreshing
  emitToSession(session._id, "order:placed", { orderId: order._id, placedBy: guest.name });

  sendResponse(res, 201, orderView(order), "Order placed! The kitchen has been notified.");
});

// GET /api/orders/:id
// Status of one order. A customer can only see orders of their OWN table session.
export const getMyOrder = asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, session: req.customerSession._id });
  if (!order) throw new ApiError(404, "Order not found");

  sendResponse(res, 200, orderView(order));
});
