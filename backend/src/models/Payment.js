// A payment attempt for a session (Razorpay online or counter).

import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    session: { type: mongoose.Schema.Types.ObjectId, ref: "Session", required: true },

    mode: { type: String, enum: ["razorpay", "cash", "upi", "card"], required: true },
    amount: { type: Number, required: true, min: 0 }, // in rupees

    // created -> payment started, success -> money received, failed -> did not go through
    status: { type: String, enum: ["created", "success", "failed"], default: "created" },

    // Razorpay details (empty for counter payments)
    razorpayOrderId: { type: String, default: null },
    razorpayPaymentId: { type: String, default: null },
    razorpaySignature: { type: String, default: null },

    // Which admin marked the counter payment as paid
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },

    // true = money was received but we could NOT apply it to the bill automatically
    // (for example the bill changed while the customer was paying). Staff must check
    // it and refund or adjust manually. These show up as an alert on the dashboard.
    needsReview: { type: Boolean, default: false },
    note: { type: String, default: "" },
  },
  { timestamps: true }
);

// A Razorpay payment id can be saved only once. This protects us from
// processing the same payment twice (webhook + frontend both calling us).
//
// We use a PARTIAL index (only documents where the id is a real string) instead of
// "sparse". A sparse index still indexes an explicit null, and these fields default to
// null, so the 2nd counter payment would crash with a duplicate-key error.
const ONLY_STRINGS = (field) => ({ partialFilterExpression: { [field]: { $type: "string" } } });

paymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, ...ONLY_STRINGS("razorpayPaymentId") });
// One Razorpay order id belongs to exactly one Payment record
paymentSchema.index({ razorpayOrderId: 1 }, { unique: true, ...ONLY_STRINGS("razorpayOrderId") });
// Only ONE open (not yet paid) Razorpay attempt per session and amount.
// This stops a double tap on "Pay online" from creating two Razorpay orders.
paymentSchema.index(
  { session: 1, amount: 1 },
  { unique: true, partialFilterExpression: { mode: "razorpay", status: "created" } }
);
paymentSchema.index({ session: 1 });
// The admin "needs a check" list, newest first
paymentSchema.index({ needsReview: 1, createdAt: -1 });

export const Payment = mongoose.model("Payment", paymentSchema);
