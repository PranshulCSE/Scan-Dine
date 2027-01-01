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

// A weak or copied-from-the-example secret lets anyone forge login tokens.
// In production we refuse to start with one.
const PLACEHOLDER_SECRETS = ["change-this-to-a-long-random-string", "changeme", "secret", "your-secret"];
// Exact copies are blocked, and so are obvious placeholder words anywhere in the secret
const looksLikePlaceholder = (secret) =>
  PLACEHOLDER_SECRETS.includes(secret.toLowerCase()) || /placeholder|change[-_]?me|change-this|replace[-_]?me|your[-_]|example/i.test(secret);
if (process.env.NODE_ENV === "production") {
  const secret = process.env.JWT_SECRET;
  if (secret.length < 32 || looksLikePlaceholder(secret)) {
    throw new Error("JWT_SECRET is too weak for production. Use a random string of at least 32 characters.");
  }
}

// CLIENT_URL may hold several addresses separated by commas (for example the real site and a staging site)
const clientUrls = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((url) => url.trim().replace(/\/$/, ""))
  .filter(Boolean);
if (clientUrls.length === 0) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("CLIENT_URL must contain at least one valid URL in production.");
  }
  clientUrls.push("http://localhost:5173"); // e.g. CLIENT_URL=" , " gave nothing in development
}

// TRUST_PROXY must be a number (0, 1, 2...) or true/false. "true" used to become NaN -> 0 silently.
const parseTrustProxy = (raw) => {
  if (raw === undefined || raw === "" || raw === "false") return 0;
  if (raw === "true") return 1;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`TRUST_PROXY must be a whole number (0, 1, 2...), "true" or "false". Got: ${raw}`);
  }
  return count;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: clientUrls[0], // the main address: used inside QR codes
  clientOrigins: clientUrls, // every address allowed by CORS and Socket.io

  // How many reverse proxies (nginx, load balancer) sit in front of the app.
  // Needed so rate limiting sees the real customer IP. 0 = no proxy (local development).
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),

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
  // No default password on purpose: seedAdmin.js refuses to run without SEED_ADMIN_PASSWORD
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || "",
};

export const isProduction = env.nodeEnv === "production";
