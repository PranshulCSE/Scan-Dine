// Dependency-free unit & HTTP smoke tests using Node's built-in test runner.
// Run with: npm test (from backend/)

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Set deterministic test env vars BEFORE dynamically importing modules that read config/env.js
process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/scandine_test";
process.env.JWT_SECRET = "test-only-random-secret-key-at-least-32-chars-0123456789";
process.env.CLIENT_URL = "https://scandine.example";
process.env.RAZORPAY_KEY_SECRET = "test_rzp_key_secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "test_rzp_webhook_secret";
process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";

const { round2 } = await import("../src/utils/money.js");
const { calculateBill, settingsFromSnapshot } = await import("../src/utils/billing.js");
const { istDay, istHour, listDays, parseDateRange } = await import("../src/utils/dateRange.js");
const { isValidCheckoutSignature, isValidWebhookSignature } = await import("../src/utils/razorpaySignature.js");
const { createCouponSchema, updateCouponSchema } = await import("../src/validators/couponValidator.js");
const { changePasswordSchema } = await import("../src/validators/authValidator.js");
const { updateSettingsSchema } = await import("../src/validators/settingsValidator.js");
const { createMenuItemSchema } = await import("../src/validators/menuItemValidator.js");
const { placeOrderSchema } = await import("../src/validators/orderValidator.js");
const { default: app } = await import("../src/app.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, "..");

test("round2 handles classic binary rounding edges and huge values", () => {
  assert.equal(round2(35.855), 35.86);
  assert.equal(round2(1.005), 1.01);
  assert.equal(round2(0.1 + 0.2), 0.3);
  assert.equal(round2(19.99 * 3), 59.97);
  assert.equal(Object.is(round2(-0), 0), true);
  assert.equal(round2(1e21), 1e21);
  assert.equal(round2(Number.NaN), 0);
});

test("calculateBill covers percent cap, flat cap, GST extra, and GST included", () => {
  const pct = calculateBill({
    subtotal: 1200,
    coupon: { type: "percent", value: 20, maxDiscount: 100 },
    settings: { gstEnabled: true, gstPercent: 5, priceIncludesGst: false },
  });
  assert.deepEqual(pct, {
    subtotal: 1200,
    discount: 100,
    gstPercent: 5,
    gstIncluded: false,
    gstAmount: 55,
    total: 1155,
  });

  const flatCapped = calculateBill({
    subtotal: 80,
    coupon: { type: "flat", value: 200 },
    settings: { gstEnabled: true, gstPercent: 5, priceIncludesGst: true },
  });
  assert.equal(flatCapped.discount, 80);
  assert.equal(flatCapped.total, 0);
  assert.equal(flatCapped.gstAmount, 0);

  const inclusive = calculateBill({
    subtotal: 105,
    coupon: null,
    settings: settingsFromSnapshot({ gstPercent: 5, gstIncluded: true }),
  });
  assert.equal(inclusive.gstAmount, 5);
  assert.equal(inclusive.total, 105);
});

test("dateRange helpers use IST and reject impossible or oversized ranges", () => {
  assert.equal(istDay("2026-12-31T20:00:00Z"), "2027-01-01");
  assert.equal(istHour("2026-12-31T20:00:00Z"), 1);
  assert.deepEqual(listDays("2026-12-30", 3), ["2026-12-30", "2026-12-31", "2027-01-01"]);

  const parsed = parseDateRange({ from: "2026-12-01", to: "2026-12-03" });
  assert.equal(parsed.days, 3);
  assert.throws(() => parseDateRange({ from: "2026-02-31" }));
  assert.throws(() => parseDateRange({ from: "2026-12-10", to: "2026-12-01" }));
  assert.throws(() => parseDateRange({ from: "2026-01-01", to: "2026-12-31" }));
});

test("razorpaySignature accepts exact 64-hex HMAC and rejects trailing non-hex chars", () => {
  const checkoutSig = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update("order_1|pay_1")
    .digest("hex");
  assert.equal(isValidCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature: checkoutSig }), true);
  assert.equal(isValidCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature: `${checkoutSig}ZZ` }), false);

  const rawBody = Buffer.from(JSON.stringify({ event: "payment.captured" }));
  const webhookSig = crypto
    .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
  assert.equal(isValidWebhookSignature(rawBody, webhookSig), true);
  assert.equal(isValidWebhookSignature(rawBody, `${webhookSig}gg`), false);
});

test("validators reject impossible dates, >72-byte passwords, bad URLs, and unsafe billPrefix", () => {
  assert.equal(createCouponSchema.safeParse({ code: "TEST", type: "flat", value: 10, expiryDate: "2027-02-31" }).success, false);
  assert.equal(updateCouponSchema.safeParse({ expiryDate: "2027-02-31T00:00:00Z" }).success, false);
  assert.equal(updateCouponSchema.safeParse({ expiryDate: "2027-02-31 00:00:00Z" }).success, false);
  assert.equal(createCouponSchema.safeParse({ code: "PCT", type: "percent", value: 101 }).success, false);

  assert.equal(changePasswordSchema.safeParse({ currentPassword: "old", newPassword: "😀".repeat(18) }).success, true);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: "old", newPassword: "😀".repeat(18) + "A" }).success, false);

  assert.equal(updateSettingsSchema.safeParse({ billPrefix: "INV/" }).success, false);
  assert.equal(updateSettingsSchema.safeParse({ billPrefix: "SD-2026_" }).success, true);

  const validCategory = "507f1f77bcf86cd799439011";
  assert.equal(
    createMenuItemSchema.safeParse({ name: "Tea", price: 40, category: validCategory, image: "javascript:alert(1)" }).success,
    false
  );
  assert.equal(
    createMenuItemSchema.safeParse({ name: "Tea", price: 40, category: validCategory, image: "https://res.cloudinary.com/demo/image/upload/tea.jpg" }).success,
    true
  );

  assert.equal(placeOrderSchema.safeParse({ items: [] }).success, false);
  assert.equal(placeOrderSchema.safeParse({ items: [{ menuItemId: validCategory, qty: 21 }] }).success, false);
});

test("env.js rejects empty/whitespace CLIENT_URL in production", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", 'import "./src/config/env.js";'], {
    cwd: backendRoot,
    env: {
      ...process.env,
      NODE_ENV: "production",
      MONGO_URI: "mongodb://127.0.0.1:27017/scandine",
      JWT_SECRET: "a8f3k29x1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q",
      CLIENT_URL: " , ",
    },
    encoding: "utf8",
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /CLIENT_URL/);
});

test("Express app serves health, 404, auth 401, validation 400, and rejects bad webhook signature", async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).success, true);

    const missing = await fetch(`${base}/api/does-not-exist`);
    assert.equal(missing.status, 404);

    const unauthAdmin = await fetch(`${base}/api/admin/orders`);
    assert.equal(unauthAdmin.status, 401);

    const unauthCustomer = await fetch(`${base}/api/sessions/me`);
    assert.equal(unauthCustomer.status, 401);

    const badLogin = await fetch(`${base}/api/admin/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", password: "" }),
    });
    assert.equal(badLogin.status, 400);

    const badWebhook = await fetch(`${base}/api/webhooks/razorpay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-razorpay-signature": "bad" },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    assert.equal(badWebhook.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
