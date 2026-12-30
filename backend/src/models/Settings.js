// Restaurant settings. There is only ONE document in this collection.
// The admin edits it from the Settings page (GST, restaurant info, etc.).

import mongoose from "mongoose";

const settingsSchema = new mongoose.Schema(
  {
    // ----- Restaurant info (shown on the menu page and the e-bill) -----
    restaurantName: { type: String, default: "ScanDine Restaurant", trim: true },
    address: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    logo: { type: String, default: "" }, // image URL

    // ----- GST -----
    gstEnabled: { type: Boolean, default: false },
    gstPercent: { type: Number, enum: [5, 12, 18], default: 5 },
    gstin: { type: String, default: "", trim: true, uppercase: true }, // GST number shown on bill
    // true  -> menu prices already include GST
    // false -> GST is added on top of the subtotal
    priceIncludesGst: { type: Boolean, default: false },

    // ----- Payment rules -----
    // true -> the customer cannot choose "pay at the counter", only online payment is offered.
    // (Only while Razorpay is set up on the server. The kitchen still receives orders right away.)
    payOnlineMandatory: { type: Boolean, default: false },

    // ----- Bill -----
    billPrefix: { type: String, default: "SD-", trim: true },
    currency: { type: String, default: "INR" },

    // Marks THE one settings document. A unique index on it means two requests that arrive
    // together on an empty database cannot create two documents.
    singleton: { type: String, default: null },
  },
  { timestamps: true }
);

// Returns the single settings document. Creates it with defaults if missing.
settingsSchema.index({ singleton: 1 }, { unique: true, partialFilterExpression: { singleton: { $type: "string" } } });

settingsSchema.statics.getSettings = async function () {
  const existing = await this.findOne();
  if (existing) return existing;

  try {
    return await this.findOneAndUpdate(
      { singleton: "main" },
      { $setOnInsert: { singleton: "main" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    // Another request created it a moment before us (duplicate key): just read it
    if (error?.code === 11000) return this.findOne();
    throw error;
  }
};

export const Settings = mongoose.model("Settings", settingsSchema);
