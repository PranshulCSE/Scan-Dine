// A physical table in the restaurant. Each table has its own QR code.

import mongoose from "mongoose";
import crypto from "crypto";

const tableSchema = new mongoose.Schema(
  {
    tableNumber: { type: Number, required: [true, "Table number is required"], unique: true, min: 1 },

    // The QR code contains this random token (e.g. /t/a8f3k29x...), NOT the table number.
    // Otherwise anyone could edit the URL and order for another table.
    qrToken: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(8).toString("hex"), // 16 random characters
    },

    // free           -> nobody is sitting
    // occupied       -> a session is active
    // bill_requested -> customer asked for the bill
    status: { type: String, enum: ["free", "occupied", "bill_requested"], default: "free" },

    // The running session of this table (null when the table is free)
    currentSession: { type: mongoose.Schema.Types.ObjectId, ref: "Session", default: null },

    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Table = mongoose.model("Table", tableSchema);