// Validation rules for the admin auth APIs.

import { z } from "zod";

export const loginSchema = z.object({
  email: z.string({ required_error: "Email is required" }).trim().toLowerCase().email("Invalid email"),
  password: z.string({ required_error: "Password is required" }).min(1, "Password is required"),
});

const newPassword = z
  .string({ required_error: "New password is required" })
  .min(8, "Password must be at least 8 characters")
  // bcrypt reads only the first 72 BYTES (emoji and accents use several bytes), so count bytes
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password is too long (max 72 bytes)");

export const changePasswordSchema = z.object({
  currentPassword: z.string({ required_error: "Current password is required" }).min(1, "Current password is required"),
  newPassword,
});

// Owner creates a staff / kitchen account
export const createAdminUserSchema = z.object({
  name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(60),
  email: z.string({ required_error: "Email is required" }).trim().toLowerCase().email("Invalid email"),
  password: newPassword,
  role: z.enum(["owner", "staff", "kitchen"]).default("staff"),
});

// Owner edits an account. Send only what should change.
export const updateAdminUserSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    role: z.enum(["owner", "staff", "kitchen"]),
    isActive: z.boolean(),
    password: newPassword, // reset the password
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: "Send at least one field to update" });
