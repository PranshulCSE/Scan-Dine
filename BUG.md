# ScanDine Backend Bug & Issue Report

Audit date: **2026-12-29**  
Scope: Entire `backend/src/` codebase, `Dockerfile`, `docker-compose.yml`, `.env` configuration checks (no secrets printed), and a read-only MongoDB Atlas check (`scandine`, MongoDB `8.0.40-patch-1d3ae863dea`, `autoIndex: false`).

> **Note:** No source files were modified during this audit. All `.js` files passed `node --check`, `.env` is not tracked in git, and all read-only Atlas smoke tests returned expected statuses.

---

## Summary Table

| ID | Severity | Area | Short Summary | Status |
|---|---|---|---|---|
| [BUG-001](#bug-001-payment-unique-sparse-index-breaks-every-2nd-payment) | **Critical** | Payments / DB | `Payment.razorpayPaymentId` uses `unique: true, sparse: true` with `default: null` — breaks 2nd+ online and counter payments | [ ] Open |
| [BUG-002](#bug-002-kitchen-can-cancel-orders-on-paid-or-closed-sessions) | **High** | Kitchen / Invoice | Kitchen can cancel orders after a session is `paid` or `closed`, breaking PDF invoice math and analytics | [ ] Open |
| [BUG-003](#bug-003-freezebill-and-refreshfrozenbill-cancellation-races) | **High** | Billing | `freezeBill` only checks `orders.length`, allowing a cancelled order to be frozen and billed; concurrent cancels race in `refreshFrozenBill` | [ ] Open |
| [BUG-004](#bug-004-closesession-walkout-mismatch-and-concurrent-order-race) | **High** | Sessions / Walkouts | `closeSession` computes `unpaidAmount` without discounts/GST and lacks an order lock, risking dropped concurrent orders | [ ] Open |
| [BUG-005](#bug-005-getsessions-shows-wrong-amountdue-for-zero-total-frozen-bills) | **High** | Admin Sessions | `getSessions` shows full pre-discount subtotal when frozen `billTotal === 0`, and omits `unpaidAmount` on walkouts | [ ] Open |
| [BUG-006](#bug-006-double-tap-race-in-createrazorpayorder) | **High** | Payments | Simultaneous `POST /api/payments/razorpay/create` calls create duplicate Razorpay orders and `Payment` docs | [ ] Open |
| [BUG-007](#bug-007-razorpay-webhook-hardening-and-onlinepayment-edge-cases) | **High** | Payments / Webhooks | Unchecked `entity.order_id`, `currency`, `status`; duplicate captured payment dropped silently; missing `!session` guard; `11000` retry loop | [ ] Open |
| [BUG-008](#bug-008-verifyrazorpaypayment-does-not-confirm-capture-status) | **Medium** | Payments | Checkout signature alone marks bills `paid` without checking `captured` vs `authorized` status | [ ] Open |
| [BUG-009](#bug-009-frozen-bill-coupon-edits-do-not-notify-admins) | **Medium** | Billing / Realtime | Applying or removing a coupon on a `bill_requested` session does not emit `bill:updated` to `admins` or handle open Razorpay orders | [ ] Open |
| [BUG-010](#bug-010-cancelbill-leaves-stale-paypreference) | **Medium** | Billing | `cancelBill` does not reset `payPreference` back to `null` | [ ] Open |
| [BUG-011](#bug-011-zero-total-empty-bill-settlement-and-dropped-couponproblem) | **Medium** | Billing / Payments | `payAtCounter` and `markPaid` allow settling a bill with 0 chargeable orders; `markPaid` drops `couponProblem` warning | [ ] Open |
| [BUG-012](#bug-012-coupon-limits-not-enforced-atomically-at-settlement) | **Medium** | Coupons | Concurrent payments can exceed both `usageLimit` and `perUserLimit` | [ ] Open |
| [BUG-013](#bug-013-inconsistent-order-queries-sessionorders-vs-ordersession) | **Medium** | Orders / Billing | Crash between `Order.create` and `Session.findOneAndUpdate` leaves orphan orders that are cooked and shown but not billed/printed | [ ] Open |
| [BUG-014](#bug-014-findorcreateopensession-missing-null-active-check-and-socket-event) | **Medium** | Sessions / Realtime | Missing `!table` guard, missing `isActive: true` claim filter, and no `table:statusChanged` (`occupied`) event to admins | [ ] Open |
| [BUG-015](#bug-015-per-ip-rate-limits-will-throttle-shared-restaurant-wifi) | **Medium** | Rate Limiting | `orderLimiter` (30/15m) and `paymentLimiter` (60/15m) are keyed by IP, throttling legitimate diners sharing Wi-Fi | [ ] Open |
| [BUG-016](#bug-016-settings-singleton-race-and-payonlinemandatory-drift) | **Medium** | Settings / Orders | Concurrent first calls to `getSettings()` can create duplicate docs; `payOnlineMandatory` comment mismatches code and can lock out guests | [ ] Open |
| [BUG-017](#bug-017-graceful-shutdown-hangs-on-socketio-connections) | **Medium** | Server / Realtime | `shutdown()` calls `httpServer.close()` without `io.close()`, forcing a 10s hang and exit code `1` | [ ] Open |
| [BUG-018](#bug-018-url-mime-type-and-query-operator-validation-gaps) | **Medium** | Security / Validation | `javascript:` URLs pass `image`/`logo`; `image/svg+xml` passes upload filter; raw `req.query.category` passed to `MenuItem.find` | [ ] Open |
| [BUG-019](#bug-019-missing-adminstaff-management-and-password-change-apis) | **Medium** | Auth / Completeness | No APIs to create/disable `staff`/`kitchen` users, change passwords, or revoke tokens; hardcoded fallback `Admin@12345` in `env.js` | [ ] Open |
| [BUG-020](#bug-020-razorpaysignature-accepts-trailing-non-hex-characters) | **Low** | Security / Payments | `Buffer.from(hex, "hex")` stops at non-hex chars, so `validSig + "ZZ"` and `validSig + "gg"` pass | [ ] Open |
| [BUG-021](#bug-021-couponvalidator-accepts-impossible-calendar-dates) | **Low** | Validation / Coupons | `"2027-02-31"` silently rolls over to `2027-03-03` | [ ] Open |
| [BUG-022](#bug-022-round2-floating-point-rounding-quirk) | **Low** | Billing / Money | `round2(35.855)` returns `35.85` instead of `35.86` | [ ] Open |
| [BUG-023](#bug-023-docker-port-mismatch-atlas-override-and-node_env-override) | **Low** | Docker / Config | `PORT=5050` mismatches `5000:5000`; `MONGO_URI` override ignores Atlas; `env_file` overrides `NODE_ENV=production` | [ ] Open |
| [BUG-024](#bug-024-missing-pagination-and-wrong-sort-on-historical-lists) | **Low** | Admin APIs | `kitchenController.getOrders` returns 200 *oldest* `served`/`cancelled` orders; `getSessions` capped at 100 without pagination | [ ] Open |
| [BUG-025](#bug-025-pdf-formatting-sanitization-and-stream-error-handling) | **Low** | PDF | Long coupon labels can overlap total; generic `"Paid at counter"` label; QR PDF doesn't sanitize restaurant name; no `doc.on("error")` | [ ] Open |
| [BUG-026](#bug-026-jwt-secret-strength-and-explicit-algorithm-checks) | **Low** | Security / Auth | No min length / placeholder check for `JWT_SECRET` in production; `jwt.verify` omits explicit `algorithms: ["HS256"]` | [ ] Open |
| [BUG-027](#bug-027-duplicate-clientrequestid-race-during-order-rollback) | **Low** | Orders | A duplicate `clientRequestId` arriving while `deleteOne` runs after a failed link can return the about-to-be-deleted order | [ ] Open |
| [BUG-028](#bug-028-phone-only-session-rejoin-and-persistent-customer-sockets) | **Low** | Sessions / Realtime | Re-join issues a guest token using only `{ qrToken, phone }`; customer sockets stay open after session closes/pays | [ ] Open |
| [BUG-029](#bug-029-analytics-limit-fallback-and-cross-midnight-hourly-bucket) | **Low** | Analytics | `?limit=0` falls back to `10`; `hourly` groups orders by `order.createdAt` hour inside the `paidAt` date window | [ ] Open |
| [BUG-030](#bug-030-missing-session-date-indexes-and-cloudinary-image-cleanup) | **Low** | DB / Storage | `sessions` lacks `{ status, paidAt }` and `{ status, closedAt }` indexes; old menu images stay orphaned in Cloudinary | [ ] Open |
| [BUG-031](#bug-031-health-endpoint-rate-limited-and-single-cors-origin) | **Low** | Express Config | `/api/health` sits under the global rate limiter; `cors()` only allows a single `CLIENT_URL` string | [ ] Open |
| [BUG-032](#bug-032-environment-readiness-testing-and-git-status-gaps) | **Low** | Ops / Testing | Razorpay keys empty, `CLIENT_URL` localhost, no automated tests, `multer` `1.4.5-lts.2` unaudited offline, uncommitted changes | [ ] Open |

---

## Critical

### BUG-001: `Payment` unique sparse index breaks every 2nd payment
- **Severity:** Critical
- **Files:**
  - `backend/src/models/Payment.js:17`, `backend/src/models/Payment.js:35`
  - `backend/src/controllers/paymentController.js:63-69`
  - `backend/src/utils/payment.js` (`settleSession`, `safely("save payment record", ...)`)
  - `backend/src/controllers/analyticsController.js` (`counterPayments` query & `paymentSplit`)
- **What's wrong:**
  ```js
  razorpayPaymentId: { type: String, default: null },
  ...
  paymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });
  ```
  In MongoDB, a `sparse` unique index skips only documents where the field is **absent** (`undefined`), **not** explicit `null`. Because `default: null` explicitly writes `razorpayPaymentId: null` to every new document, MongoDB indexes it.
- **Verified:** Confirmed with Node: `new Payment({ ... }).razorpayPaymentId === null` and the schema index is `{ unique: true, sparse: true }`. On Atlas, the `payments` collection does **not** exist yet — so fixing this before creating any payment avoids needing to drop a bad index in Atlas.
- **Impact:**
  - **Razorpay:** The 2nd `POST /api/payments/razorpay/create` fails with **HTTP 409 (`razorpayPaymentId already exists`)**, leaving an orphaned order created on Razorpay.
  - **Counter (cash/UPI/card):** Every counter payment after the 1st hits `E11000` inside `safely("save payment record", ...)`, which silently swallows the error and only logs it. The session becomes `paid` with **no `Payment` record**, causing `analyticsController` (`paymentSplit.cash / upi / card`) to silently lose every counter payment after the 1st so `online + cash + upi + card !== totals.revenue`.
- **Fix:** Replace `sparse: true` with a partial filter (matching `Order.js`):
  ```js
  paymentSchema.index(
    { razorpayPaymentId: 1 },
    { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: "string" } } }
  );
  ```
  If the server is ever started before this fix and creates the old index in Atlas, drop `razorpayPaymentId_1` from the `payments` collection before restarting.
- [ ] Fixed

---

## High

### BUG-002: Kitchen can cancel orders on `paid` or `closed` sessions
- **Severity:** High
- **Files:**
  - `backend/src/controllers/kitchenController.js:12-18`, `backend/src/controllers/kitchenController.js:70-92`
  - `backend/src/utils/billPdf.js:28-40`
  - `backend/src/controllers/analyticsController.js` (`getSummary` / `getTopItems` order query)
- **What's wrong:** `updateOrderStatus` checks only `ALLOWED_MOVES[order.status].includes(newStatus)` without checking the parent session's status. Any order still in `placed`, `preparing`, or `ready` after a guest pays (or after staff closes the session as a walkout) can be changed to `cancelled`.
- **Impact:** `refreshFrozenBill` returns early when `session.status !== "bill_requested"`, so `billSnapshot.subtotal` and `billSnapshot.total` stay unchanged — while `buildBillData` (PDF tax invoice) and `analyticsController` both exclude `cancelled` orders. The printed e-bill's line items no longer sum to the subtotal/total, and `orders`/`itemsSold`/`top-items` diverge from `revenue`.
- **Fix:** Load the order's `Session` before cancelling and return `409` if `session.status` is `"paid"` or `"closed"` (handle post-payment issues via a refund/credit flow instead).
- [ ] Fixed

### BUG-003: `freezeBill` and `refreshFrozenBill` cancellation races
- **Severity:** High
- **Files:**
  - `backend/src/utils/billing.js` (`freezeBill`, `refreshFrozenBill`)
- **What's wrong:**
  - `freezeBill` locks with `{ _id: session._id, status: "active", orders: { $size: session.orders.length } }`. If the kitchen cancels an existing order between `buildBill()` and `findOneAndUpdate()`, the array length does **not** change, so the bill freezes with a stale snapshot that still charges for the cancelled order.
  - `refreshFrozenBill` has no version/optimistic lock: if two orders on the same `bill_requested` session are cancelled concurrently, the earlier read can overwrite the later write with a stale snapshot.
- **Fix:** Add a numeric `billVersion` (or `orderVersion`) counter on `Session`, `$inc` it whenever an order is linked or cancelled (or coupon changes), and match on that exact value in `freezeBill`, `refreshFrozenBill`, and `closeSession`.
- [ ] Fixed

### BUG-004: `closeSession` walkout mismatch and concurrent-order race
- **Severity:** High
- **Files:**
  - `backend/src/controllers/adminSessionController.js:154-177`
- **What's wrong:**
  - `unpaidAmount` is computed as the raw sum of non-cancelled orders (ignoring coupons and GST), whereas `getSessions` shows `billSnapshot.total` when `status === "bill_requested"`. Walkout reports in `analyticsController` therefore disagree with the session list.
  - Line `170` updates with `{ _id: session._id, status: session.status, paymentStatus: "unpaid" }` without checking `orders: { $size: session.orders.length }` (or a version counter). If a guest places an order between reading orders and closing an "empty" table, the session closes with `unpaidAmount: 0` and disappears from walkouts.
- **Fix:** For `bill_requested` sessions, use `session.billSnapshot.total` (or compute with `buildBill` for `active` sessions so GST/discount conventions are consistent and documented). Add the order-count/version condition to `Session.findOneAndUpdate`.
- [ ] Fixed

### BUG-005: `getSessions` shows wrong `amountDue` for zero-total frozen bills
- **Severity:** High
- **Files:**
  - `backend/src/controllers/adminSessionController.js:61-79` (specifically line `72`)
- **What's wrong:**
  ```js
  amountDue: billTotal > 0 ? billTotal : subtotal,
  ```
  If a `bill_requested` or `paid` session has a 100% coupon so `billSnapshot.total === 0` while `subtotal > 0`, `amountDue` displays the **full pre-discount subtotal** instead of `0`. The returned object also omits `unpaidAmount` for `walkout` sessions.
- **Fix:** Check `session.status !== "active" ? billTotal : subtotal` (instead of `billTotal > 0`), and include `unpaidAmount: session.unpaidAmount` in the response payload.
- [ ] Fixed

### BUG-006: Double-tap race in `createRazorpayOrder`
- **Severity:** High
- **Files:**
  - `backend/src/controllers/paymentController.js:42-69`
  - `backend/src/models/Payment.js:16`
- **What's wrong:** Two simultaneous `POST /api/payments/razorpay/create` requests both see no existing `created` payment, both call `razorpay.orders.create()`, and both insert a `Payment` document. `razorpayOrderId` also has no unique index.
- **Impact:** Duplicate Razorpay orders and duplicate pending `Payment` records for the same session and amount.
- **Fix:** Add a unique partial index on `{ session: 1, amount: 1 }` for `{ mode: "razorpay", status: "created" }` (or acquire a short lock / upsert slot before calling Razorpay), and add a unique partial index on `razorpayOrderId` where `{ $type: "string" }`.
- [ ] Fixed

### BUG-007: Razorpay webhook hardening and `onlinePayment` edge cases
- **Severity:** High
- **Files:**
  - `backend/src/controllers/webhookController.js:14`, `backend/src/controllers/webhookController.js:40-56`
  - `backend/src/utils/onlinePayment.js:31-68`
- **What's wrong:**
  1. `webhookController` never checks that `entity.order_id` is a non-empty string. If `order_id` is `null`/`undefined`, `Payment.findOne({ razorpayOrderId: entity.order_id })` can match counter payment records (which have `razorpayOrderId: null`).
  2. Does not verify `entity.currency === "INR"` or `entity.status === "captured"` (relevant for `order.paid`).
  3. If a **second distinct** `razorpayPaymentId` is ever captured for the same `razorpayOrderId`, `Payment.findOneAndUpdate({ _id: payment._id, status: "created" }, ...)` returns `null` and `confirmOnlinePayment` reports `"already"` (HTTP 200), **silently dropping the duplicate captured payment** instead of flagging it for refund review.
  4. If `confirmOnlinePayment` hits MongoDB error `11000` (e.g., mismatched `order_id` reusing an existing `razorpayPaymentId`), `errorHandler` returns `409`, causing Razorpay to keep retrying the webhook.
  5. `confirmOnlinePayment` dereferences `session.billSnapshot.total` without checking `if (!session)` (throws `TypeError` / 500 if session was deleted).
- **Fix:** Validate `typeof entity.order_id === "string" && entity.order_id.length > 0`, `entity.currency === "INR"`, and `entity.status === "captured"`. When `status !== "created"`, compare `existing.razorpayPaymentId !== razorpayPaymentId` and create/flag a `needsReview` alert if different. Guard `if (!session)` in `confirmOnlinePayment`.
- [ ] Fixed

---

## Medium

### BUG-008: `verifyRazorpayPayment` does not confirm capture status
- **Severity:** Medium
- **Files:** `backend/src/controllers/paymentController.js:90-119`
- **What's wrong:** Bills are settled immediately upon validating the checkout HMAC signature (`order_id|payment_id`), without fetching the payment from Razorpay to verify `status === "captured"` (vs `"authorized"`).
- **Impact:** If automatic capture is ever turned off in the Razorpay dashboard, an authorized-only payment unlocks the meal/e-bill even if it expires and auto-refunds later.
- **Fix:** Fetch the payment via `razorpay.payments.fetch(paymentId)` (confirming `status === "captured"`, `order_id === orderId`, `currency === "INR"`, and `amount === expectedPaise`), or keep settlement strictly on `payment.captured` webhook while returning a pending status from `/verify`.
- [ ] Fixed

### BUG-009: Frozen-bill coupon edits do not notify admins
- **Severity:** Medium
- **Files:** `backend/src/controllers/billController.js:64-86`, `backend/src/controllers/billController.js:100-117`
- **What's wrong:** When a customer calls `POST /api/sessions/me/coupon` or `DELETE /api/sessions/me/coupon` on a `bill_requested` session, `saveCoupon` emits `bill:updated` only to `session:<id>`, **not** to `admins` (unlike `refreshFrozenBill`). It also leaves any existing `status: "created"` Razorpay payment open for the old amount (though `confirmOnlinePayment` later catches amount mismatch and flags `needsReview`).
- **Fix:** Emit `bill:updated` to `admins` with `{ sessionId, tableNumber, total: bill.total }` (same payload as `refreshFrozenBill`), and mark superseded `status: "created"` Razorpay payments for the old amount as `"failed"` (or warn the guest if an online payment is in progress).
- [ ] Fixed

### BUG-010: `cancelBill` leaves stale `payPreference`
- **Severity:** Medium
- **Files:** `backend/src/controllers/billController.js` (`cancelBill`)
- **What's wrong:** `cancelBill` resets `status: "active"`, `billSnapshot: EMPTY_BILL`, and `billRequestedAt: null`, but leaves `payPreference` as `"counter"` or `"online"`.
- **Impact:** After unfreezing and ordering more items, the admin panel still displays the old payment preference.
- **Fix:** Include `payPreference: null` in the `cancelBill` update.
- [ ] Fixed

### BUG-011: Zero-total empty-bill settlement and dropped `couponProblem`
- **Severity:** Medium
- **Files:**
  - `backend/src/controllers/billController.js:159-185` (`payAtCounter`)
  - `backend/src/controllers/adminSessionController.js:114-135` (`markPaid`)
- **What's wrong:**
  - If all orders in a `bill_requested` session are cancelled (`billSnapshot.subtotal === 0` and `total === 0`), guests can still call `payAtCounter` and staff can still call `markPaid`, burning a sequential invoice number (`SD-000xxx`) and writing a Rs.0 `Payment`. (Note: a `subtotal > 0` bill discounted to `total === 0` by a 100% coupon *should* still be closeable as paid.)
  - In `markPaid`, when `session.status === "active"`, `const frozen = await freezeBill(session)` returns `couponProblem`, which is silently discarded — staff gets no notice if a coupon expired right at payment time.
- **Fix:** Reject `payAtCounter` / `markPaid` when `billSnapshot.subtotal <= 0` (suggest closing the table instead). Include `couponProblem` in `markPaid`'s response when present.
- [ ] Fixed

### BUG-012: Coupon limits not enforced atomically at settlement
- **Severity:** Medium
- **Files:**
  - `backend/src/utils/billing.js` (`findUsableCoupon`)
  - `backend/src/utils/payment.js` (`settleSession` coupon update)
- **What's wrong:** `findUsableCoupon` checks `usageLimit` and `perUserLimit` before payment, and `settleSession` unconditionally runs `Coupon.findOneAndUpdate({ code }, { $inc: { usedCount: 1 } })` and `CouponUsage.create(...)`.
- **Impact:** Beyond the single-use race noted in `README.MD`, concurrent settlements can push `usedCount` past **any** `usageLimit` and create more `CouponUsage` records than `perUserLimit`.
- **Fix:** Add `usedCount: { $lt: coupon.usageLimit }` (when `usageLimit !== null`) to the atomic increment filter, and consider MongoDB transactions (Atlas supports them!) when enforcing `perUserLimit` strictly at payment time. Log/flag if a concurrent payment exhausted the coupon after the bill was frozen.
- [ ] Fixed

### BUG-013: Inconsistent order queries (`session.orders` vs `Order.session`)
- **Severity:** Medium
- **Files:**
  - `backend/src/controllers/orderController.js` (`Order.create` → `Session.findOneAndUpdate` → `Order.deleteOne`)
  - Query by `Order.session`: `backend/src/utils/sessionView.js`, `backend/src/controllers/kitchenController.js:47`, `backend/src/controllers/adminSessionController.js:45,94`, `backend/src/controllers/analyticsController.js`
  - Query by `session.orders`: `backend/src/utils/billing.js` (`getSessionSubtotal`), `backend/src/utils/billPdf.js:28`, `backend/src/controllers/adminSessionController.js` (`closeSession`)
- **What's wrong:** If the Node process crashes between `Order.create` and `Session.findOneAndUpdate` (or `Order.deleteOne`), an orphan order exists with `order.session = session._id` that is **not** in `session.orders`. It shows up in the kitchen queue, customer view, and admin session totals, yet is never billed or included on the PDF invoice.
- **Fix:** Wrap order creation + `session.orders` push in a MongoDB transaction (supported on Atlas), **or** standardize reads on `session.orders` / add a reconciliation script/check.
- [ ] Fixed

### BUG-014: `findOrCreateOpenSession` missing null/active check and socket event
- **Severity:** Medium
- **Files:** `backend/src/controllers/sessionController.js` (`findOrCreateOpenSession`)
- **What's wrong:**
  1. `Table.findById(tableId)` is dereferenced without checking `if (!table)` (throws `500` if the table was deleted mid-race).
  2. The atomic claim `Table.findOneAndUpdate({ _id: table._id, currentSession: null }, ...)` does not check `isActive: true`, so a table deactivated mid-request can still open a session.
  3. No `emitToAdmins("table:statusChanged", { tableId, tableNumber, status: "occupied" })` is emitted when a table opens.
- **Fix:** Guard `if (!table) throw new ApiError(404, ...)`, add `isActive: true` to the claim filter, and emit `table:statusChanged` with `status: "occupied"` upon claiming.
- [ ] Fixed

### BUG-015: Per-IP rate limits will throttle shared restaurant Wi-Fi
- **Severity:** Medium
- **Files:**
  - `backend/src/routes/orderRoutes.js:15-21` (`max: 30` per 15 min per IP)
  - `backend/src/routes/paymentRoutes.js:15-21` (`max: 60` per 15 min per IP)
  - `backend/src/routes/sessionRoutes.js:25-31` (`max: 60` per 15 min per IP)
- **What's wrong:** Because every diner on restaurant Wi-Fi shares one public IP, 30 orders in 15 minutes across the entire restaurant will trigger HTTP `429` during lunch/dinner rush.
- **Fix:** Since `protectCustomer` already runs before `orderLimiter` and `paymentLimiter`, pass `keyGenerator: (req) => String(req.customerSession._id)` (with fallback to `req.ip`), and raise `startLimiter` if expecting busy Wi-Fi traffic.
- [ ] Fixed

### BUG-016: `Settings` singleton race and `payOnlineMandatory` drift
- **Severity:** Medium
- **Files:**
  - `backend/src/models/Settings.js:23-24`, `backend/src/models/Settings.js:34-40`
  - `backend/src/controllers/settingsController.js` (`updateSettings`)
  - `backend/src/controllers/orderController.js` (`placeOrder`)
- **What's wrong:**
  1. `Settings.getSettings()` does `findOne()` then `create({})` with no fixed `_id` or unique key, so concurrent first requests on an empty DB can create duplicate `Settings` docs.
  2. The comment in `Settings.js` states `payOnlineMandatory: true` means *"customer must pay online before the order is sent to the kitchen"*, but `orderController` never enforces it (only `payAtCounter` checks it; `README.MD` lists prepaid ordering as roadmap).
  3. If Razorpay keys are later removed (or `RAZORPAY_WEBHOOK_SECRET` is missing) while `payOnlineMandatory` stays `true` in the DB, guests are completely locked out of paying (`pay-at-counter` returns `403` and `razorpay/create` returns `503`).
- **Fix:** Use a fixed singleton key (e.g., `_id: "default"` or `findOneAndUpdate({}, { $setOnInsert: {} }, { upsert: true, new: true })`). Align the comment/docs with actual behavior, and check `isRazorpayConfigured` in `payAtCounter` (or warn in `settingsController` if webhook secret is unset).
- [ ] Fixed

### BUG-017: Graceful shutdown hangs on Socket.io connections
- **Severity:** Medium
- **Files:**
  - `backend/src/server.js:27-51` (line `40`: `httpServer.close(...)`)
  - `backend/src/socket/index.js` (`initSocket`)
- **What's wrong:** `shutdown()` calls `httpServer.close()` without closing Socket.io (`io.close()`). Any open WebSocket client prevents `httpServer.close()` from completing, so every stop/deploy hangs for 10 seconds and exits with code **`1`**.
- **Fix:** Export a `closeSocket()` helper calling `io?.close()` and invoke it (plus `httpServer.closeIdleConnections?.()`) inside `shutdown()`.
- [ ] Fixed

### BUG-018: URL, MIME-type, and query-operator validation gaps
- **Severity:** Medium
- **Files:**
  - `backend/src/validators/menuItemValidator.js:12`
  - `backend/src/validators/settingsValidator.js:13`
  - `backend/src/middleware/upload.js:13`
  - `backend/src/controllers/menuItemController.js` (`getMenuItems` `filter.category`)
- **What's wrong:**
  1. `z.string().trim().url()` accepts `javascript:alert(1)` and `data:` URLs for both `menuItem.image` and `settings.logo`. **Verified in Node:** both schemas returned `success: true` for `"javascript:alert(1)"`.
  2. `upload.js` checks `file.mimetype.startsWith("image/")`, allowing `image/svg+xml` and trusting the client-declared MIME type.
  3. `menuItemController.getMenuItems` assigns raw `req.query.category` directly to `filter.category`, allowing Express `qs` object operators (e.g., `?category[$ne]=...`).
- **Fix:**
  - Validate URLs with `new URL(val)` and allow only `protocol === "https:" || protocol === "http:"`.
  - Allowlist raster MIME types (`["image/jpeg", "image/png", "image/webp", "image/gif"]`) in `upload.js`.
  - Validate `category` with an ObjectId regex (or coerce with `String(category)`).
- [ ] Fixed

### BUG-019: Missing admin/staff management and change-password APIs
- **Severity:** Medium
- **Files:**
  - `backend/src/routes/authRoutes.js`
  - `backend/src/models/Admin.js` (`role`, `isActive`)
  - `backend/src/scripts/seedAdmin.js`
  - `backend/src/config/env.js:44`
- **What's wrong:** `Admin` supports `owner`, `staff`, and `kitchen` roles plus `isActive`, and `seedAdmin.js` tells the owner *"Login with the password from your .env file, then change it."* However, only `POST /login` and `GET /me` exist — there are no APIs to create/list/update/disable staff or kitchen accounts, change passwords, or invalidate tokens after a password change (`passwordChangedAt`). Additionally, `env.js:44` falls back to hardcoded `"Admin@12345"` if `SEED_ADMIN_PASSWORD` is unset.
- **Fix:** Add owner-only admin CRUD endpoints (`POST/GET/PATCH /api/admin/users`), a `POST /api/admin/auth/change-password` route, `passwordChangedAt` check in `protectAdmin`, and require `SEED_ADMIN_PASSWORD` explicitly in `seedAdmin.js`.
- [ ] Fixed

---

## Low / Hardening / Config / Operational

### BUG-020: `razorpaySignature` accepts trailing non-hex characters
- **Severity:** Low
- **File:** `backend/src/utils/razorpaySignature.js:12-32`
- **What's wrong:** `Buffer.from(givenHex, "hex")` stops reading at the first non-hex character. **Verified in Node:** both `validSig + "ZZ"` and `validSig + "gg"` return `true`.
- **Fix:** Check `/^[0-9a-f]{64}$/i.test(givenHex)` before decoding.
- [ ] Fixed

### BUG-021: `couponValidator` accepts impossible calendar dates
- **Severity:** Low
- **File:** `backend/src/validators/couponValidator.js:13-15`
- **What's wrong:** Unlike `dateRange.js`, `expirySchema` does not confirm the parsed date matches the input string. **Verified in Node:** `"2027-02-31"` passes validation and silently turns into `2027-03-03T18:29:59.999Z`.
- **Fix:** Reuse the calendar round-trip check from `dateRange.js` (`isRealDay`).
- [ ] Fixed

### BUG-022: `round2()` floating-point rounding quirk
- **Severity:** Low
- **File:** `backend/src/utils/money.js:5`
- **What's wrong:** `Math.round((amount + Number.EPSILON) * 100) / 100` breaks for numbers `>= 2` because `Number.EPSILON` is smaller than 1 ULP. **Verified in Node:** `round2(35.855)` returns `35.85` instead of `35.86`.
- **Fix:** Perform calculations in integer paise where possible, or use `Math.round((amount + Math.sign(amount) * 1e-9) * 100) / 100`.
- [ ] Fixed

### BUG-023: Docker port mismatch, Atlas override, and `NODE_ENV` override
- **Severity:** Low (High if running via Docker)
- **Files:** `docker-compose.yml:19-25`, `backend/Dockerfile:4`, `backend/.env`
- **What's wrong:**
  1. `backend/.env` sets `PORT=5050`, while `docker-compose.yml:23-24` hardcodes `5000:5000` (and `README.MD` documents `localhost:5000`). Inside Docker, port `5000` will not reach the API on `5050`.
  2. `docker-compose.yml` overrides `MONGO_URI` with `mongodb://mongo:27017/scandine`, ignoring your Atlas connection string.
  3. `env_file: ./backend/.env` overrides `Dockerfile`'s `ENV NODE_ENV=production` back to `development`.
- **Fix:** Align `PORT` (e.g., `ports: ["${PORT:-5000}:${PORT:-5000}"]`), pin `NODE_ENV: production` in `docker-compose.yml` `environment:` if desired, and document whether Docker should target local `mongo` or Atlas.
- [ ] Fixed

### BUG-024: Missing pagination and wrong sort on historical lists
- **Severity:** Low
- **Files:** `backend/src/controllers/kitchenController.js:48`, `backend/src/controllers/adminSessionController.js` (`getSessions`)
- **What's wrong:** `kitchenController.getOrders` always sorts `{ createdAt: 1 }` with `.limit(200)`, so `?status=served,cancelled` returns the 200 **oldest** orders ever rather than the newest. `getSessions` caps at `100` with no pagination or date filter.
- **Fix:** Sort descending for historical statuses (`served`/`cancelled`), and add `page`/`limit` (and date range) query params.
- [ ] Fixed

### BUG-025: PDF formatting, sanitization, and stream error handling
- **Severity:** Low
- **Files:**
  - `backend/src/utils/billPdf.js:100`, `backend/src/utils/billPdf.js:172-187`
  - `backend/src/controllers/tableController.js` (`downloadAllQrPdf`)
  - `backend/src/controllers/ebillController.js` (`sendBillPdf`)
- **What's wrong:**
  - `totalRow` sets `lineBreak: false` without truncation, so long coupon codes can overlap the discount value.
  - `paymentMode` prints generic `"Paid at counter"` instead of cash/UPI/card.
  - `billPdf.js` line-item row wrapping can misalign if an extremely long dish name crosses a page break.
  - `tableController.downloadAllQrPdf` passes raw `settings.restaurantName` to PDFKit without `toPdfText` sanitization.
  - Neither streaming PDF endpoint attaches `doc.on("error", ...)`.
- **Fix:** Extract `toPdfText` to a shared helper, wrap/truncate long labels in `totalRow`, fetch the successful `Payment.mode` for cash/UPI/card display, estimate wrapped item height before drawing, and attach PDF stream error handlers.
- [ ] Fixed

### BUG-026: `JWT_SECRET` strength and explicit algorithm checks
- **Severity:** Low
- **Files:** `backend/src/config/env.js:11-16`, `backend/src/utils/token.js:17`, `backend/src/utils/customerToken.js:22`
- **What's wrong:** `env.js` does not reject weak secrets or the `.env.example` placeholder in production, and neither `verifyToken` nor `verifyCustomerToken` passes `{ algorithms: ["HS256"] }` to `jwt.verify`. (Your current local `.env` `JWT_SECRET` is 43 chars and non-placeholder.)
- **Fix:** Enforce a minimum length (e.g., 32 chars) and block the example placeholder when `NODE_ENV === "production"`; pass `{ algorithms: ["HS256"] }` to `jwt.verify`.
- [ ] Fixed

### BUG-027: Duplicate `clientRequestId` race during order rollback
- **Severity:** Low
- **File:** `backend/src/controllers/orderController.js` (`placeOrder` catch `11000` & `Order.deleteOne`)
- **What's wrong:** If a duplicate request arrives in the narrow window after `Order.create` fails to link to a `bill_requested` session and before `Order.deleteOne` completes, the `11000` handler can return that about-to-be-deleted order with HTTP `200`.
- **Fix:** Eliminated automatically when using a MongoDB transaction (see BUG-013); otherwise confirm `order._id` is linked in `session.orders` before returning `200`.
- [ ] Fixed

### BUG-028: Phone-only session rejoin and persistent customer sockets
- **Severity:** Low
- **Files:** `backend/src/controllers/sessionController.js` (`alreadyJoined`), `backend/src/socket/index.js` (`authenticate`)
- **What's wrong:** Anyone with a table's `qrToken` and another diner's phone number can receive a token for that guest (acceptable trade-off for no-signup QR dining, worth acknowledging). Customer sockets also stay open in `session:<id>` until JWT expiry even after a session is `paid` or `closed`.
- **Fix:** Optional — disconnect sockets in `session:<id>` after emitting `session:paid` / `session:statusChanged("closed")` (with a short delay so clients receive the event).
- [ ] Fixed

### BUG-029: Analytics `?limit=0` fallback and cross-midnight hourly bucket
- **Severity:** Low
- **File:** `backend/src/controllers/analyticsController.js` (`getTopItems` `limit`, `getSummary` `hourly`)
- **What's wrong:** `parseInt(req.query.limit, 10) || 10` silently turns `?limit=0` into `10`. Also `hourly` buckets orders by `order.createdAt` hour for sessions selected by `paidAt`, so an order placed at 23:50 on Day 1 and paid at 00:15 on Day 2 appears in Day 2's hour `23`.
- **Fix:** Validate `limit` strictly (or clamp `Math.max(..., 1)` after checking `Number.isFinite`), and document the cross-midnight behavior or query `hourly` orders by `order.createdAt`.
- [ ] Fixed

### BUG-030: Missing `sessions` date indexes and orphaned Cloudinary images
- **Severity:** Low
- **Files:** `backend/src/models/Session.js`, `backend/src/controllers/menuItemController.js` (`updateMenuItem`, `deleteMenuItem`)
- **What's wrong:** `sessions` has no index on `{ status: 1, paidAt: 1 }` or `{ status: 1, closedAt: 1 }` for analytics/walkout date queries. Updating or deleting menu items leaves old uploaded image files orphaned in Cloudinary.
- **Fix:** Add both compound indexes to `Session.js` and optionally store `imagePublicId` to delete old Cloudinary assets on replace/delete.
- [ ] Fixed

### BUG-031: `/api/health` is rate-limited and CORS allows only one origin
- **Severity:** Low
- **File:** `backend/src/app.js:42-45`, `backend/src/app.js:61-77`
- **What's wrong:** `/api/health` sits under the global 300/15m rate limiter (harmless for a single 30s health check, less ideal behind multi-node probes). `cors()` accepts only one `CLIENT_URL` string (no comma-separated preview/staging origins).
- **Fix:** Register `/api/health` before the rate limiter and optionally parse comma-separated `CLIENT_URL` origins.
- [ ] Fixed

### BUG-032: Environment readiness, testing, and git hygiene
- **Severity:** Low
- **Files:** `backend/.env`, `backend/package.json`, `backend/package-lock.json`, git working tree
- **Items observed:**
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are all empty (`onlinePaymentsEnabled: false`; online payments & webhooks return `503`).
  - `CLIENT_URL` is currently localhost (update to your production URL before printing QR codes, since QR codes embed `CLIENT_URL`).
  - `TRUST_PROXY` is unset (defaults to `0`; set to `1` behind nginx/load balancer).
  - `NODE_ENV` is `development`.
  - No automated test suite exists (`package.json` scripts are only `dev`, `start`, `seed:admin`, `seed:demo`).
  - `package-lock.json` pins `multer` `1.4.5-lts.2` (no `npm audit` could be run offline).
  - 13 modified and 5 untracked files are currently uncommitted in git (`analyticsController.js`, `ebillController.js`, `billPdf.js`, `dateRange.js`, `Dockerfile`, `docker-compose.yml`, `seedDemo.js`, etc.).
- [ ] Addressed / tracked

---

## Known Limitations Already Documented in `README.MD`
- A single-use coupon applied on two tables simultaneously can be redeemed twice (expanded in [BUG-012](#bug-012-coupon-limits-not-enforced-atomically-at-settlement)).
- Bill PDFs print the current restaurant name and GSTIN rather than a historical snapshot from bill time.
- Hindi/non-Latin item names render as `?` in PDFs until a Noto font is embedded.

---

## Live Atlas Snapshot (Read-Only Check)
- **Database:** `scandine` on MongoDB Atlas (`8.0.40-patch-1d3ae863dea`), connected successfully.
- **Counts:** `settings: 1`, `admins: 1` (owner), `categories: 5`, `menuitems: 19` (18 available), `tables: 8` (all active), `coupons: 2`, `orders: 0`, `sessions: 0`.
- **Not yet created:** `payments`, `couponusages`, `counters` (so BUG-001 has not created a bad index in Atlas yet).
- **Smoke-tested read-only routes:** `/api/health` (200), `/api/menu` (200, 5 categories / 19 items), `/api/settings/public` (200), `/api/tables/nonexistenttoken` (404), `/api/admin/orders` unauth (401), `/api/sessions/me` unauth (401), `/api/does-not-exist` (404).
- **Not run:** Write/mutating flows against Atlas (to avoid polluting your DB) and `npm audit` (no network access).

---

## Recommended Fix Order
1. **Before running any payment test:** BUG-001 (`Payment.js` partial unique index).
2. **Before real orders/billing:** BUG-002, BUG-003, BUG-004, BUG-005, BUG-011, BUG-013, BUG-015, BUG-017.
3. **Before enabling Razorpay:** BUG-006, BUG-007, BUG-008, BUG-009, BUG-012, BUG-020, and set Razorpay env vars.
4. **Before production launch:** BUG-016, BUG-018, BUG-019, BUG-023, BUG-026, BUG-032 + add automated integration tests.
