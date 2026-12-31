// Validation rules for the admin coupon APIs.

import { z } from "zod";

// The admin picks an expiry DATE (like 2026-12-31). The coupon should work
// during that whole day, so we store it as 11:59:59 PM Indian time of that day.
// An empty value means "never expires".
const isRealDay = (day) => {
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
};

const expirySchema = z
  .union([z.null(), z.literal("").transform(() => null), z.string().trim(), z.date()])
  .transform((value, ctx) => {
    if (value === null) return null;

    const isPlainDate = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

    // ISO datetimes ("2027-02-31T00:00:00Z") are checked on their calendar part too
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && !isRealDay(value.slice(0, 10))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "This date does not exist in the calendar" });
      return z.NEVER;
    }

    // "2027-02-31" does not exist. JavaScript would quietly turn it into 3 March, so we check
    // that the day is a real calendar day.
    if (isPlainDate && !isRealDay(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "This date does not exist in the calendar" });
      return z.NEVER;
    }

    const date = isPlainDate ? new Date(`${value}T23:59:59.999+05:30`) : new Date(value);

    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid expiry date" });
      return z.NEVER;
    }
    return date;
  });

// A number that can also be empty/null (used for "no limit")
const optionalLimit = (schema) => z.union([z.null(), z.literal("").transform(() => null), schema]);

const couponFields = {
  description: z.string().trim().max(150, "Description is too long").optional(),
  type: z.enum(["percent", "flat"], { errorMap: () => ({ message: "Type must be percent or flat" }) }),
  value: z.coerce.number({ invalid_type_error: "Value must be a number" }).min(1, "Value must be at least 1").max(100000),
  minOrderValue: z.coerce.number().min(0, "Minimum order cannot be negative").optional(),
  maxDiscount: optionalLimit(z.coerce.number().min(1, "Maximum discount must be at least 1")).optional(),
  expiryDate: expirySchema.optional(),
  usageLimit: optionalLimit(z.coerce.number().int("Must be a whole number").min(1, "Usage limit must be at least 1")).optional(),
  perUserLimit: z.coerce.number().int("Must be a whole number").min(1, "Per-user limit must be at least 1").optional(),
  isActive: z.boolean().optional(),
};

export const createCouponSchema = z
  .object({
    // Saved in CAPITAL letters, only A-Z, 0-9, "-" and "_"
    code: z
      .string({ required_error: "Coupon code is required" })
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,20}$/, "Code must be 3-20 characters (letters, numbers, - or _)"),
    ...couponFields,
  })
  .refine((data) => data.type !== "percent" || data.value <= 100, {
    message: "A percentage coupon cannot be more than 100",
    path: ["value"],
  })
  // (an invalid date already has its own error above, so check only real dates here)
  .refine((data) => !(data.expiryDate instanceof Date) || data.expiryDate > new Date(), {
    message: "Expiry date must be in the future",
    path: ["expiryDate"],
  });

// Updating: the code itself cannot be changed (old bills refer to it).
// Every field is optional, but send at least one.
export const updateCouponSchema = z
  .object(couponFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: "Send at least one field to update" });
