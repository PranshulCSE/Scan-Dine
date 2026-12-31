// Validation rules for the admin settings API.

import { z } from "zod";
import { httpUrl } from "../utils/safeUrl.js";

// Indian GSTIN format: 2 digits + 5 letters + 4 digits + letter + letter/digit + Z + letter/digit
const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;

export const updateSettingsSchema = z
  .object({
    restaurantName: z.string().trim().min(1, "Restaurant name is required").max(80),
    address: z.string().trim().max(200),
    phone: z.string().trim().max(20),
    logo: httpUrl("Logo must be a valid URL").or(z.literal("")),

    gstEnabled: z.boolean(),
    gstPercent: z.coerce
      .number()
      .refine((value) => [5, 12, 18].includes(value), "GST must be 5, 12 or 18"),
    gstin: z.string().trim().toUpperCase().regex(GSTIN_REGEX, "Enter a valid 15-character GSTIN").or(z.literal("")),
    priceIncludesGst: z.boolean(),

    payOnlineMandatory: z.boolean(),

    billPrefix: z
      .string()
      .trim()
      .min(1, "Bill prefix is required")
      .max(10)
      .regex(/^[A-Za-z0-9_-]+$/, "Bill prefix can only use letters, numbers, - and _"),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: "Send at least one field to update" });
