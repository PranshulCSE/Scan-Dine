// A tiny collection that keeps running numbers (like the bill number).
// Each document is one counter:  { _id: "bill", seq: 125 }
//
// "$inc" is atomic in MongoDB, so even if two tables pay at the exact same moment,
// they always get two DIFFERENT numbers.

import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
  _id: { type: String },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model("Counter", counterSchema);