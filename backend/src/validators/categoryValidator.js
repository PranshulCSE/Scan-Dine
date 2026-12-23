// Validation rules for category APIs.

import { z } from "zod";

const categoryFields = {
  name: z.string({ required_error: "Category name is required" }).trim().min(1, "Category name is required").max(50, "Name is too long"),
  displayOrder: z.coerce.number().int("Order must be a whole number").min(0).optional(),
  isActive: z.boolean().optional(),
};

// Creating: name is required
export const createCategorySchema = z.object(categoryFields);

// Updating: every field is optional, but send at least one
export const updateCategorySchema = z
  .object(categoryFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: "Send at least one field to update" });