// Discount coupon created by the admin.
// Example: WELCOME10 = 10% off, minimum order Rs.300, maximum discount Rs.100.

import mongoose from "mongoose";

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, "Coupon code is required"],
      unique: true,
      uppercase: true, // saved as WELCOME10 even if typed as welcome10
      trim: true,
    },
    description: { type: String, default: "", trim: true },

    // percent -> value is a percentage (10 = 10%)
    // flat    -> value is a fixed amount in rupees (50 = Rs.50 off)
    type: { type: String, enum: ["percent", "flat"], required: true },
    value: { type: Number, required: true, min: [1, "Value must be at least 1"] },

    minOrderValue: { type: Number, default: 0 }, // coupon works only above this subtotal
    maxDiscount: { type: Number, default: null }, // cap for percent coupons (null = no cap)

    expiryDate: { type: Date, default: null }, // null = never expires

    usageLimit: { type: Number, default: null }, // total uses allowed (null = unlimited)
    usedCount: { type: Number, default: 0, min: 0 },
    perUserLimit: { type: Number, default: 1 }, // how many times one phone number can use it

    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Coupon = mongoose.model("Coupon", couponSchema);
