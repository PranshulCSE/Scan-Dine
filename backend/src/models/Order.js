// One order = one "round" of ordering inside a session
// (for example: first starters, later main course, later dessert).

import mongoose from "mongoose";

// A dish inside an order.
// We COPY the name and price here (snapshot) instead of only saving a reference,
// because the menu price may change later but this order must stay the same.
const orderItemSchema = new mongoose.Schema(
  {
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItem", required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    isVeg: { type: Boolean, default: true },
    qty: { type: Number, required: true, min: [1, "Quantity must be at least 1"] },
    note: { type: String, default: "", trim: true }, // e.g. "less spicy"
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    session: { type: mongoose.Schema.Types.ObjectId, ref: "Session", required: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "Table", required: true },

    // Which person at the table placed this order
    placedBy: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
    },

    items: {
      type: [orderItemSchema],
      validate: [(items) => items.length > 0, "Order must have at least one item"],
    },

    // Kitchen workflow
    status: {
      type: String,
      enum: ["placed", "preparing", "ready", "served", "cancelled"],
      default: "placed",
    },

    // Sum of (price x qty) of this order
    orderTotal: { type: Number, default: 0 },
  },
  { timestamps: true } // createdAt = when the order was placed
);

orderSchema.index({ session: 1 });
orderSchema.index({ status: 1, createdAt: -1 }); // kitchen queue

export const Order = mongoose.model("Order", orderSchema);