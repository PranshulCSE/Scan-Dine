// Creates and configures the Express app.
// We keep this separate from server.js so the app is easy to test.

import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import { env, isProduction } from "./config/env.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import authRoutes from "./routes/authRoutes.js";
import adminUserRoutes from "./routes/adminUserRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import menuItemRoutes from "./routes/menuItemRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import tableRoutes from "./routes/tableRoutes.js";
import publicRoutes from "./routes/publicRoutes.js";
import sessionRoutes from "./routes/sessionRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import kitchenRoutes from "./routes/kitchenRoutes.js";
import couponRoutes from "./routes/couponRoutes.js";
import settingsRoutes from "./routes/settingsRoutes.js";
import adminSessionRoutes from "./routes/adminSessionRoutes.js";
import adminPaymentRoutes from "./routes/adminPaymentRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import webhookRoutes from "./routes/webhookRoutes.js";

const app = express();

// Behind nginx / a cloud load balancer? Then trust its X-Forwarded-For header
// so rate limiting and logs use the real client IP.
if (env.trustProxy > 0) {
  app.set("trust proxy", env.trustProxy);
}

// ---------- Security and basic middleware ----------

app.use(helmet()); // adds safe HTTP headers

app.use(
  cors({
    origin: env.clientOrigins, // only our frontend address(es) can call this API from a browser
    credentials: true,
  })
);

// The Razorpay webhook needs the RAW request body to verify its signature,
// so it is mounted BEFORE express.json() (which would convert the body to an object).
app.use("/api/webhooks", express.raw({ type: "application/json", limit: "1mb" }), webhookRoutes);

app.use(express.json({ limit: "1mb" })); // read JSON request bodies

if (!isProduction) {
  app.use(morgan("dev")); // logs every request in the terminal while developing
}

// Simple route to check that the server is running
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ScanDine API is running",
    time: new Date().toISOString(),
  });
});

// A general DoS floor to protect the API from floods. Many guests and staff share one restaurant
// WiFi (one IP), so this stays generous; per-table/per-admin limits protect the sensitive routes.
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Please try again later." },
  })
);

// ---------- Routes ----------

// Public (customers)
app.use("/api", publicRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/orders", orderRoutes);

// Admin
app.use("/api/admin/auth", authRoutes);
app.use("/api/admin/users", adminUserRoutes);
app.use("/api/admin/categories", categoryRoutes);
app.use("/api/admin/menu-items", menuItemRoutes);
app.use("/api/admin/upload", uploadRoutes);
app.use("/api/admin/tables", tableRoutes);
app.use("/api/admin/orders", kitchenRoutes);
app.use("/api/admin/coupons", couponRoutes);
app.use("/api/admin/settings", settingsRoutes);
app.use("/api/admin/sessions", adminSessionRoutes);
app.use("/api/admin/payments", adminPaymentRoutes);
app.use("/api/admin/analytics", analyticsRoutes);

// (more routes will be added here in the next commits)

// ---------- Error handling (must be LAST) ----------

app.use(notFound);
app.use(errorHandler);

export default app;
