// Validation rules for menu item APIs.

import { z } from "zod";
import { httpUrl } from "../utils/safeUrl.js";

// A MongoDB id is 24 hex characters
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

const menuItemFields = {
  name: z.string({ required_error: "Item name is required" }).trim().min(1, "Item name is required").max(100, "Name is too long"),
  description: z.string().trim().max(300, "Description is too long").optional(),
  price: z.coerce.number({ invalid_type_error: "Price must be a number" }).min(0, "Price cannot be negative").max(100000),
  image: httpUrl("Image must be a valid URL").or(z.literal("")).optional(),
  category: objectId,
  isVeg: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  isBestseller: z.boolean().optional(),
  prepTime: z.coerce.number().int().min(1).max(180).optional(),
};

// Creating: name, price and category are required
export const createMenuItemSchema = z.object(menuItemFields);

// Updating: all fields optional, but send at least one
export const updateMenuItemSchema = z
  .object(menuItemFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: "Send at least one field to update" });

// Quick on/off switch for "sold out"
export const availabilitySchema = z.object({
  isAvailable: z.boolean({ required_error: "isAvailable is required" }),
});
