// Admin APIs to manage menu items (dishes).

import { MenuItem } from "../models/MenuItem.js";
import { Category } from "../models/Category.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// Makes a search text safe to use inside a regex (so "(" or "*" do not break it)
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Throws an error if the given category id does not exist
const ensureCategoryExists = async (categoryId) => {
  const exists = await Category.exists({ _id: categoryId });
  if (!exists) throw new ApiError(400, "Selected category does not exist");
};

// GET /api/admin/menu-items?category=&search=&isVeg=&isAvailable=
export const getMenuItems = asyncHandler(async (req, res) => {
  const { category, search, isVeg, isAvailable } = req.query;

  const filter = {};
  if (category) filter.category = category;
  if (isVeg === "true" || isVeg === "false") filter.isVeg = isVeg === "true";
  if (isAvailable === "true" || isAvailable === "false") filter.isAvailable = isAvailable === "true";
  if (search) filter.name = { $regex: escapeRegex(String(search).trim()), $options: "i" };

  const items = await MenuItem.find(filter)
    .populate("category", "name") // include the category name, not just its id
    .sort({ createdAt: -1 });

  sendResponse(res, 200, items);
});

// POST /api/admin/menu-items
export const createMenuItem = asyncHandler(async (req, res) => {
  await ensureCategoryExists(req.body.category);

  const item = await MenuItem.create(req.body);
  sendResponse(res, 201, item, "Menu item created");
});

// PUT /api/admin/menu-items/:id
export const updateMenuItem = asyncHandler(async (req, res) => {
  if (req.body.category) await ensureCategoryExists(req.body.category);

  const item = await MenuItem.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!item) throw new ApiError(404, "Menu item not found");

  sendResponse(res, 200, item, "Menu item updated");
});

// PATCH /api/admin/menu-items/:id/availability
// Used by the quick "sold out" toggle in the admin panel.
export const setAvailability = asyncHandler(async (req, res) => {
  const item = await MenuItem.findByIdAndUpdate(
    req.params.id,
    { isAvailable: req.body.isAvailable },
    { new: true }
  );
  if (!item) throw new ApiError(404, "Menu item not found");

  sendResponse(res, 200, item, item.isAvailable ? "Item is now available" : "Item marked as sold out");
});

// DELETE /api/admin/menu-items/:id
// Old orders are not affected, because orders keep their own copy of name and price.
export const deleteMenuItem = asyncHandler(async (req, res) => {
  const item = await MenuItem.findByIdAndDelete(req.params.id);
  if (!item) throw new ApiError(404, "Menu item not found");

  sendResponse(res, 200, null, "Menu item deleted");
});