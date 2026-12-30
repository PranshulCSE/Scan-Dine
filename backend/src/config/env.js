// Loads the .env file and exports all settings from one place.
// Other files import "env" from here instead of reading process.env directly,
// so we always know which variables the app needs.

import dotenv from "dotenv";

dotenv.config();

// These variables are compulsory. If one is missing, we stop right away
// with a clear message instead of failing later in a confusing way.
const requiredVars = ["MONGO_URI", "JWT_SECRET"];

for (const name of requiredVars) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}. Check your .env file.`);
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",

  // How many reverse proxies (nginx, load balancer) sit in front of the app.
  // Needed so rate limiting sees the real customer IP. 0 = no proxy (local development).
  trustProxy: Number(process.env.TRUST_PROXY) || 0,

  // Cloudinary (image storage). Optional: without these, image upload is disabled.
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME,
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY,
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET,

  // Razorpay (online payments). Optional: without these keys only counter payment works.
  razorpayKeyId: process.env.RAZORPAY_KEY_ID,
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,

  // Used only by the seed script to create the first admin
  seedAdminName: process.env.SEED_ADMIN_NAME || "Restaurant Owner",
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || "owner@scandine.com",
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || "Admin@12345",
};

export const isProduction = env.nodeEnv === "production";