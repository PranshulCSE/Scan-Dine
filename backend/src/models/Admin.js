// Admin = anyone who logs into the dashboard (owner, staff or kitchen).
// Customers do NOT have accounts. They only get a table session.

import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const adminSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Name is required"], trim: true },

    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },

    // We store only the hashed password, never the real one.
    // select:false means it is NOT returned in queries unless we ask for it.
    passwordHash: { type: String, required: true, select: false },

    // owner   -> full access
    // staff   -> orders, tables, payments
    // kitchen -> only live orders
    role: { type: String, enum: ["owner", "staff", "kitchen"], default: "staff" },

    // Lets the owner disable an account without deleting it
    isActive: { type: Boolean, default: true },

    // Set whenever the password changes. Login tokens made BEFORE this moment stop working.
    passwordChangedAt: { type: Date, default: null },
  },
  { timestamps: true } // adds createdAt and updatedAt automatically
);

// Hash a plain password and store it in passwordHash
adminSchema.methods.setPassword = async function (plainPassword) {
  this.passwordHash = await bcrypt.hash(plainPassword, 10);
  this.passwordChangedAt = new Date();
};

// Check a plain password against the stored hash
// (the admin must be fetched with .select("+passwordHash"))
adminSchema.methods.comparePassword = function (plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

export const Admin = mongoose.model("Admin", adminSchema);
