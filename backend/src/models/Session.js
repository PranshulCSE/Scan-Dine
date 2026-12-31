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
    gstIncluded: { type: Boolean, default: false }, // true = GST was already inside the menu prices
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

    // Goes up by 1 every time something that changes the bill happens (an order is added,
    // an order is cancelled, the bill is recalculated). The bill code saves a bill only if
    // this number is still what it read, so two things happening at once cannot overwrite
    // each other with an outdated total.
    billVersion: { type: Number, default: 0 },

    // Coupon applied to this session (only the code is stored here)
    couponCode: { type: String, default: null },
    // Phone number of the guest who applied the coupon (used for the "per user" limit)
    couponPhone: { type: String, default: null },

    billSnapshot: { type: billSnapshotSchema, default: () => ({}) },

    paymentStatus: { type: String, enum: ["unpaid", "paid"], default: "unpaid" },
    paymentMode: { type: String, enum: ["razorpay", "counter"], default: null },

    // What the customer said they will do (so staff know what to expect).
    // This is NOT a payment, the session is "paid" only when money is really received.
    payPreference: { type: String, enum: ["online", "counter"], default: null },

    billNumber: { type: String, default: null }, // e.g. SD-000125, created when paid

    billRequestedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },

    // Filled when staff close a session without payment (e.g. guests left without paying)
    closedAt: { type: Date, default: null },
    closeNote: { type: String, default: "" },
    // How much was still unpaid when the session was closed. More than 0 = a "walkout".
    unpaidAmount: { type: Number, default: 0 },
  },
  { timestamps: true } // createdAt = when the session started
);

// Quickly find the running session of a table, or list all unpaid sessions
sessionSchema.index({ table: 1, status: 1 });
sessionSchema.index({ paymentStatus: 1, status: 1 });
// Reports: "bills paid between two dates" and "tables closed between two dates"
sessionSchema.index({ status: 1, paidAt: 1 });
sessionSchema.index({ status: 1, closedAt: 1 });
// Filtered lists of sessions, newest first
sessionSchema.index({ status: 1, createdAt: -1 });
// Two sessions can never share a bill number (only sessions that already have one are checked)
sessionSchema.index({ billNumber: 1 }, { unique: true, partialFilterExpression: { billNumber: { $type: "string" } } });

export const Session = mongoose.model("Session", sessionSchema);
