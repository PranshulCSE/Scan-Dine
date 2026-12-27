// Validation rules for the kitchen / admin order APIs.

import { z } from "zod";

export const updateOrderStatusSchema = z.object({
  status: z.enum(["preparing", "ready", "served", "cancelled"], {
    errorMap: () => ({ message: "Status must be preparing, ready, served or cancelled" }),
  }),
});