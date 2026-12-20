// Menu category, e.g. Starters, Main Course, Desserts, Beverages.

import mongoose from "mongoose";

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      unique: true,
      trim: true,
    },

    // Smaller number = shown first on the menu
    displayOrder: { type: Number, default: 0 },

    // Hidden categories do not appear to customers
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Category = mongoose.model("Category", categorySchema);