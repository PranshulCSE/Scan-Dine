// Creates the first owner account and the default settings.
// Run once with:  npm run seed:admin
// (it is safe to run again, it will not create duplicates)

import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Admin } from "../models/Admin.js";
import { Settings } from "../models/Settings.js";

const seed = async () => {
  try {
    // A built-in default password would be known to everyone, so we require your own
    if (env.seedAdminPassword.length < 8) {
      throw new Error("Set SEED_ADMIN_PASSWORD in your .env file (at least 8 characters), then run this again.");
    }
    if (Buffer.byteLength(env.seedAdminPassword, "utf8") > 72) {
      throw new Error("SEED_ADMIN_PASSWORD is too long: bcrypt uses only the first 72 bytes. Use a shorter password.");
    }

    await mongoose.connect(env.mongoUri);
    console.log("Connected to MongoDB");

    // Make sure the settings document exists
    await Settings.getSettings();

    const email = env.seedAdminEmail.toLowerCase();
    const existing = await Admin.findOne({ email });

    if (existing) {
      console.log(`Owner already exists: ${email}`);
    } else {
      const owner = new Admin({ name: env.seedAdminName, email, role: "owner" });
      await owner.setPassword(env.seedAdminPassword);
      await owner.save();
      console.log(`Owner created: ${email}`);
      console.log("Login with the password from your .env file, then change it.");
    }
  } catch (error) {
    console.error("Seeding failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seed();
