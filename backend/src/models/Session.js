// A Session = one table's visit, from the first QR scan until payment.
// All orders of that visit are linked here, and the final bill is made from them.
// Many people at the same table (family) can join the same session.

import mongoose from "mongoose";

// A person who joined the session from their own phone
const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// The final bill amounts. Saved (frozen) when the customer requests the bill,
// so later changes in menu price or GST never change an old bill.
const billSnapshotSchema = new mongoose.Schema(
  {
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    gstPercent: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
  },
  { _id: false }
);

const sessionSchema = new mongoose.Schema(
  {
    table: { type: mongoose.Schema.Types.ObjectId, ref: "Table", required: true },

    customers: [customerSchema],

    // active          -> customers are ordering
    // bill_requested  -> bill is frozen, waiting for payment
    // paid            -> payment received
    // closed          -> table released
    status: {
      type: String,
      enum: ["active", "bill_requested", "paid", "closed"],
      default: "active",
    },

    orders: [{ type: mongoose.Schema.Types.ObjectId, ref: "Order" }],

    // Coupon applied to this session (only the code is stored here)
    couponCode: { type: String, default: null },

    billSnapshot: { type: billSnapshotSchema, default: () => ({}) },

    paymentStatus: { type: String, enum: ["unpaid", "paid"], default: "unpaid" },
    paymentMode: { type: String, enum: ["razorpay", "counter"], default: null },

    billNumber: { type: String, default: null }, // e.g. SD-000125, created when paid

    billRequestedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true } // createdAt = when the session started
);

// Quickly find the running session of a table, or list all unpaid sessions
sessionSchema.index({ table: 1, status: 1 });
sessionSchema.index({ paymentStatus: 1, status: 1 });

export const Session = mongoose.model("Session", sessionSchema);