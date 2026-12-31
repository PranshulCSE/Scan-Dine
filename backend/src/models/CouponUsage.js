// Records every time a coupon is used.
// This is how we enforce "perUserLimit" (one phone number can use a coupon only N times).

import mongoose from "mongoose";

const couponUsageSchema = new mongoose.Schema(
  {
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", required: true },
    phone: { type: String, required: true, trim: true },
    session: { type: mongoose.Schema.Types.ObjectId, ref: "Session", required: true },
    discountGiven: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// To count "how many times did this phone use this coupon?" quickly
couponUsageSchema.index({ coupon: 1, phone: 1 });
// One usage record per coupon and bill (a bill is paid only once)
couponUsageSchema.index({ coupon: 1, session: 1 }, { unique: true });

export const CouponUsage = mongoose.model("CouponUsage", couponUsageSchema);
