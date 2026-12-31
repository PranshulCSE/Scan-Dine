// Public APIs used by customers. No login needed.

import { Category } from "../models/Category.js";
import { MenuItem } from "../models/MenuItem.js";
import { Settings } from "../models/Settings.js";
import { Table } from "../models/Table.js";
import { isRazorpayConfigured } from "../config/razorpay.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// GET /api/menu
// Returns the menu grouped by category:
// [ { _id, name, items: [ ... ] }, ... ]
// Sold-out items are included (isAvailable: false) so the app can show them greyed out.
export const getMenu = asyncHandler(async (req, res) => {
  // Only visible categories, in the order set by the admin
  const categories = await Category.find({ isActive: true })
    .sort({ displayOrder: 1, name: 1 })
    .lean();

  const items = await MenuItem.find({ category: { $in: categories.map((c) => c._id) } })
    .sort({ isBestseller: -1, name: 1 })
    .lean();

  // Put each item under its category
  const menu = categories
    .map((category) => ({
      _id: category._id,
      name: category.name,
      items: items.filter((item) => String(item.category) === String(category._id)),
    }))
    .filter((category) => category.items.length > 0); // skip empty categories

  sendResponse(res, 200, menu);
});

// GET /api/tables/:qrToken
// Called when a customer scans the QR. Tells the app which table it is
// and whether someone is already sitting there (so we can show "Join this table").
export const getTableByToken = asyncHandler(async (req, res) => {
  const table = await Table.findOne({ qrToken: req.params.qrToken });

  // Same message for "wrong token" and "disabled table" - we do not reveal which
  if (!table || !table.isActive) {
    throw new ApiError(404, "This QR code is not valid. Please ask the staff for help.");
  }

  sendResponse(res, 200, {
    tableNumber: table.tableNumber,
    isOccupied: table.status !== "free",
  });
});

// GET /api/settings/public
// Only the settings a customer needs (restaurant name, GST info, payment rule).
export const getPublicSettings = asyncHandler(async (req, res) => {
  const s = await Settings.getSettings();

  sendResponse(res, 200, {
    restaurantName: s.restaurantName,
    address: s.address,
    phone: s.phone,
    logo: s.logo,
    gstEnabled: s.gstEnabled,
    gstPercent: s.gstPercent,
    priceIncludesGst: s.priceIncludesGst,
    // Only true while online payment can really work (otherwise the guest would have no way to pay)
    payOnlineMandatory: Boolean(s.payOnlineMandatory && isRazorpayConfigured),
    // The app shows the "Pay Online" button only when this is true
    onlinePaymentsEnabled: isRazorpayConfigured,
    currency: s.currency,
  });
});
