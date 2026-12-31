// MongoDB connection using Mongoose.

import mongoose from "mongoose";
import { env } from "./env.js";

// Logs connection problems that happen AFTER startup (the app keeps running and Mongoose reconnects)
mongoose.connection.on("error", (error) => console.error("[db] MongoDB error:", error.message));
mongoose.connection.on("disconnected", () => console.warn("[db] MongoDB disconnected, trying to reconnect..."));
mongoose.connection.on("reconnected", () => console.log("[db] MongoDB reconnected"));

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
