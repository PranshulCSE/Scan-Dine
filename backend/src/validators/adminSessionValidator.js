// Validation rules for the admin session APIs.

import { z } from "zod";

export const markPaidSchema = z.object({
  mode: z.enum(["cash", "upi", "card"], {
    errorMap: () => ({ message: "Payment mode must be cash, upi or card" }),
  }),
});

export const closeSessionSchema = z.object({
  note: z.string().trim().max(200, "Note is too long (max 200 characters)").optional(),
  // true = close even though there are unpaid orders (for example guests left without paying)
  force: z.boolean().optional(),
});