// Customer APIs for placing and tracking orders.

import { Order } from "../models/Order.js";
import { Session } from "../models/Session.js";
import { MenuItem } from "../models/MenuItem.js";
import { Category } from "../models/Category.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { round2 } from "../utils/money.js";
import { Table } from "../models/Table.js";
import { emitToAdmins } from "../socket/index.js";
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

  // 1. Double-tap protection: if this exact request was already processed, return that order
  if (clientRequestId) {
    const existing = await Order.findOne({ session: session._id, clientRequestId });
    if (existing) return sendResponse(res, 200, orderView(existing), "Order already placed");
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

  // 5. Save the order
  let order;
  try {
    order = await Order.create({
      session: session._id,
      table: session.table,
      placedBy: { name: guest.name, phone: guest.phone },
      items: orderItems,
      orderTotal,
      clientRequestId: clientRequestId || null,
    });
  } catch (error) {
    // Two identical requests arrived at the same moment: the unique index stopped the second one.
    if (error.code === 11000 && clientRequestId) {
      const existing = await Order.findOne({ session: session._id, clientRequestId });
      if (existing) return sendResponse(res, 200, orderView(existing), "Order already placed");
    }
    throw error;
  }

  // 6. Link the order to the session, but ONLY if the session is still "active".
  // If the customer's family member pressed "Request Bill" a moment ago, this fails,
  // and we cancel this order instead of adding it to a bill that is already frozen.
  const linked = await Session.findOneAndUpdate(
    { _id: session._id, status: "active" },
    { $push: { orders: order._id } }
  );
  if (!linked) {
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

  sendResponse(res, 201, orderView(order), "Order placed! The kitchen has been notified.");
});

// GET /api/orders/:id
// Status of one order. A customer can only see orders of their OWN table session.
export const getMyOrder = asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, session: req.customerSession._id });
  if (!order) throw new ApiError(404, "Order not found");

  sendResponse(res, 200, orderView(order));
});