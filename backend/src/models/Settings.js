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
    // true -> customer must pay online before the order is sent to the kitchen
    payOnlineMandatory: { type: Boolean, default: false },

    // ----- Bill -----
    billPrefix: { type: String, default: "SD-", trim: true },
    currency: { type: String, default: "INR" },
  },
  { timestamps: true }
);

// Returns the single settings document. Creates it with defaults if missing.
settingsSchema.statics.getSettings = async function () {
  let settings = await this.findOne();
  if (!settings) {
    settings = await this.create({});
  }
  return settings;
};

export const Settings = mongoose.model("Settings", settingsSchema);