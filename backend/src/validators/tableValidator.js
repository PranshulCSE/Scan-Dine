// Validation rules for table APIs.

import { z } from "zod";

export const createTableSchema = z.object({
  tableNumber: z.coerce
    .number({ invalid_type_error: "Table number must be a number" })
    .int("Table number must be a whole number")
    .min(1, "Table number must be at least 1")
    .max(999, "Table number is too large"),
});
