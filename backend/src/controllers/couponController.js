// Admin APIs to manage discount coupons.

import { Coupon } from "../models/Coupon.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// Adds helpful read-only fields for the admin table
const couponView = (coupon) => {
  const data = coupon.toObject ? coupon.toObject() : coupon;
  return {
    ...data,
    isExpired: Boolean(data.expiryDate && new Date(data.expiryDate) < new Date()),
    remainingUses: data.usageLimit === null ? null : Math.max(data.usageLimit - data.usedCount, 0),
  };
};

// GET /api/admin/coupons
export const getCoupons = asyncHandler(async (req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 });
  sendResponse(res, 200, coupons.map(couponView));
});

// POST /api/admin/coupons
export const createCoupon = asyncHandler(async (req, res) => {
  // A duplicate code is rejected by the unique index (the error handler sends 409)
  // A flat coupon has no maximum discount (same rule as updateCoupon)
  const coupon = await Coupon.create(req.body.type === "flat" ? { ...req.body, maxDiscount: null } : req.body);
  sendResponse(res, 201, couponView(coupon), "Coupon created");
});

// PUT /api/admin/coupons/:id
export const updateCoupon = asyncHandler(async (req, res) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) throw new ApiError(404, "Coupon not found");

  coupon.set(req.body);

  // The "type" and "value" may have been sent separately, so check them together here
  if (coupon.type === "percent" && coupon.value > 100) {
    throw new ApiError(400, "A percentage coupon cannot be more than 100");
  }
  // maxDiscount makes sense only for percentage coupons
  if (coupon.type === "flat") coupon.maxDiscount = null;

  await coupon.save();
  sendResponse(res, 200, couponView(coupon), "Coupon updated");
});

// PATCH /api/admin/coupons/:id/toggle
// Quick switch to enable/disable a coupon without deleting it.
export const toggleCoupon = asyncHandler(async (req, res) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) throw new ApiError(404, "Coupon not found");

  coupon.isActive = !coupon.isActive;
  await coupon.save();

  sendResponse(res, 200, couponView(coupon), coupon.isActive ? "Coupon enabled" : "Coupon disabled");
});
