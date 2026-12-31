// A single dish on the menu.

import mongoose from "mongoose";

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Item name is required"], trim: true },
    description: { type: String, default: "", trim: true },

    // Price in rupees
    price: { type: Number, required: [true, "Price is required"], min: [0, "Price cannot be negative"] },

    image: { type: String, default: "" }, // image URL (Cloudinary)

    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },

    isVeg: { type: Boolean, default: true }, // true = veg, false = non-veg
    isAvailable: { type: Boolean, default: true }, // admin can switch off when sold out
    isBestseller: { type: Boolean, default: false },

    prepTime: { type: Number, default: 15, min: 0 }, // approx. minutes to prepare
  },
  { timestamps: true }
);

// Speeds up the most common menu query: items of a category that are available
menuItemSchema.index({ category: 1, isAvailable: 1 });

export const MenuItem = mongoose.model("MenuItem", menuItemSchema);
