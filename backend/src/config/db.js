// MongoDB connection using Mongoose.

import mongoose from "mongoose";
import { env } from "./env.js";

export const connectDB = async () => {
  try {
    await mongoose.connect(env.mongoUri);
    console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  } catch (error) {
    // If the database is not reachable the app is useless, so we exit.
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
};
