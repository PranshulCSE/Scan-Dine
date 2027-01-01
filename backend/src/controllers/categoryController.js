// Admin APIs to manage menu categories (Starters, Main Course, ...).

import { Category } from "../models/Category.js";
import { MenuItem } from "../models/MenuItem.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// GET /api/admin/categories
// Returns all categories (also hidden ones) with the number of items in each.
export const getCategories = asyncHandler(async (req, res) => {
  const categories = await Category.find().sort({ displayOrder: 1, name: 1 }).lean();

  // Count items per category in one query
  const counts = await MenuItem.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

  const data = categories.map((category) => ({
    ...category,
    itemCount: countMap.get(String(category._id)) || 0,
  }));

  sendResponse(res, 200, data);
});

// POST /api/admin/categories
export const createCategory = asyncHandler(async (req, res) => {
  // If the name already exists, the error handler sends a 409 automatically
  const category = await Category.create(req.body);
  sendResponse(res, 201, category, "Category created");
});

// PUT /api/admin/categories/:id
export const updateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findByIdAndUpdate(req.params.id, req.body, {
    new: true, // return the updated document
    runValidators: true,
  });

  if (!category) throw new ApiError(404, "Category not found");

  sendResponse(res, 200, category, "Category updated");
});

// DELETE /api/admin/categories/:id
export const deleteCategory = asyncHandler(async (req, res) => {
  // Do not allow deleting a category that still has dishes,
  // otherwise those dishes would be left without a category.
  const itemCount = await MenuItem.countDocuments({ category: req.params.id });
  if (itemCount > 0) {
    throw new ApiError(
      400,
      `This category has ${itemCount} item(s). Move or delete them first, or hide the category instead.`
    );
  }

  const category = await Category.findByIdAndDelete(req.params.id);
  if (!category) throw new ApiError(404, "Category not found");

  // A dish may have been assigned to this category right as it was deleted: restore it
  const newlyAdded = await MenuItem.countDocuments({ category: req.params.id });
  if (newlyAdded > 0) {
    try {
      await Category.create(category.toObject());
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    throw new ApiError(
      400,
      `This category has ${newlyAdded} item(s). Move or delete them first, or hide the category instead.`
    );
  }

  sendResponse(res, 200, null, "Category deleted");
});