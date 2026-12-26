// Validation rules for placing an order.
//
// Notice: the customer sends only WHICH dish and HOW MANY. The price is never
// accepted from the frontend, we always read it from the database.

import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid item id");

const orderLineSchema = z.object({
  menuItemId: objectId,
  qty: z.coerce
    .number({ invalid_type_error: "Quantity must be a number" })
    .int("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(20, "Maximum 20 of one item per order"),
  note: z.string().trim().max(100, "Note is too long (max 100 characters)").optional(),
});

export const placeOrderSchema = z.object({
  items: z
    .array(orderLineSchema, { required_error: "Items are required" })
    .min(1, "Your cart is empty")
    .max(30, "Too many items in one order"),

  // A random id created by the frontend for each "Place Order" click.
  // If the customer double-taps or the network retries, we do not create a second order.
  clientRequestId: z.string().trim().min(8).max(64).optional(),
});