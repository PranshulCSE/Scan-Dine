# ScanDine Backend Bug & Issue Report

Audit date: **2026-12-30**  
Scope: Entire `backend/` codebase (`backend/src/`, `package.json`, `Dockerfile`, `docker-compose.yml`, `.env.example`).

> **Notes:**
> - All `.js` files under `backend/src/` passed `node --check`.
> - Pure in-memory Node verification was run for selected edge cases (`round2`, `couponValidator`, `cloudinaryImage`, `env.js` parsing, `bcryptjs` 72-byte behavior, `socket.io` `close()`, and `mongoose` `save()` on a deleted document).
> - No source files were modified, and no database writes or network requests were performed. `backend/.env` was not read to avoid exposing secrets, and `npm audit` could not be run offline.
> - Most items from the previous **2026-12-29** audit are already fixed in the current codebase (see [Already Fixed From Previous Audit](#already-fixed-from-previous-audit) at the bottom).

---

## Summary Table

| ID | Severity | Area | Short Summary | Status |
|---|---|---|---|---|
| [BUG-001](#bug-001-settlesession-has-no-billversion-or-total-guard) | **Major** | Payments / Billing | `settleSession()` updates without checking `billVersion` or `billSnapshot.total` (payment/bill mismatch race) | [ ] Open |
| [BUG-002](#bug-002-global-api-rate-limit-blocks-shared-restaurant-wi-fi) | **Major** | Rate Limiting | Global `/api` limit (`300/15m` per IP) runs ahead of all routes, defeating `perTableLimiter` | [ ] Open |
| [BUG-003](#bug-003-graceful-shutdown-still-hangs-10s-and-exits-with-code-1) | **Major** | Server / Realtime | `await closeSocket()` runs before `httpServer.closeIdleConnections?.()`, hanging on keep-alive sockets | [ ] Open |
| [BUG-004](#bug-004-kitchen-order-cancellation-has-two-toctou-races) | **Major** | Kitchen / Billing | Order cancel checks `session.status` non-atomically and bumps `billVersion` *after* updating the order | [ ] Open |
| [BUG-005](#bug-005-supersedeopenonlinepayments-race-and-missing-call-sites) | **Major** | Billing / Payments | `saveCoupon` kills new payments or no-op changes; `refreshFrozenBill` and `closeSession` never supersede open ones | [ ] Open |
| [BUG-006](#bug-006-createrazorpayorder-stale-bill-and-30s-placeholder-race) | **Major** | Payments | `createRazorpayOrder()` can create orders for stale bills; 30s placeholder deletion causes duplicates/`DocumentNotFoundError` | [ ] Open |
| [BUG-007](#bug-007-refreshfrozenbill-silently-drops-after-5-retries-and-hides-stripped-coupons) | **Major** | Billing / Realtime | Silently leaves a stale frozen bill after 5 failed retries; omits `couponProblem` when stripping an expired coupon | [ ] Open |
| [BUG-008](#bug-008-coupon-peruserlimit-not-enforced-atomically-at-settlement) | **Major** | Coupons | Concurrent payments by the same phone can exceed `perUserLimit` | [ ] Open |
| [BUG-009](#bug-009-duplicate-clientrequestid-can-return-200-for-a-rolled-back-order) | **Major** | Orders / Billing | Duplicate request between step (b) and (c) can return `200` right before the order is deleted; crash leaves unbilled item | [ ] Open |
| [BUG-010](#bug-010-revoked-or-password-changed-admins-keep-live-websocket-access) | **Major** | Auth / Realtime | Socket auth skips `passwordChangedAt`; disabling/resetting an admin never disconnects live `admins` sockets | [ ] Open |
| [BUG-011](#bug-011-getpublicsettings-can-lock-out-ui-payments-when-razorpay-is-disabled) | **Major** | Settings / Public API | Returns `payOnlineMandatory: true` even when `onlinePaymentsEnabled: false` | [ ] Open |
| [BUG-012](#bug-012-last-owner-toctou-race-in-updateadminuser) | **Minor** | Admin Users / Concurrency | Two owners disabling/demoting each other simultaneously can leave zero active owners | [ ] Open |
| [BUG-013](#bug-013-deletetable-toctou-race) | **Minor** | Tables / Concurrency | Checks `table.status !== "free"` then calls `deleteOne()` without an atomic filter | [ ] Open |
| [BUG-014](#bug-014-category-delete-and-menu-item-createupdate-race) | **Minor** | Menu / Concurrency | Deleting a category while creating/updating an item can orphan the item's category reference | [ ] Open |
| [BUG-015](#bug-015-resolvepayment-concurrent-overwrite-race) | **Minor** | Payments / Concurrency | Concurrent resolves read `needsReview: true` and overwrite each other's `note` | [ ] Open |
| [BUG-016](#bug-016-savecoupon-misses-billversion-on-active-sessions-and-returns-stale-code) | **Minor** | Coupons / Billing | Skips `billVersion` bump when `active`, doesn't guard `!fresh`, and returns hardcoded `coupon.code` | [ ] Open |
| [BUG-017](#bug-017-paypreference-not-updated-when-reusing-an-existing-razorpay-order) | **Minor** | Payments / Realtime | Switching back from `counter` to `online` leaves `payPreference: "counter"` and emits no admin event | [ ] Open |
| [BUG-018](#bug-018-markpaid-leaves-table-status-stale-if-settlesession-returns-409) | **Minor** | Admin Sessions | If `freezeBill()` runs on an `active` session and `settleSession()` fails, table stays `occupied` | [ ] Open |
| [BUG-019](#bug-019-orphaned-empty-active-session-if-crash-before-cleanup) | **Minor** | Sessions | Crash between `Session.create()` and `Session.deleteOne()` leaves an empty `active` session in `openTables` | [ ] Open |
| [BUG-020](#bug-020-inconsistent-order-queries-sessionorders-vs-ordersession) | **Minor** | Orders / Billing | Billing and PDFs query `session.orders`; views, kitchen, admin sessions, and analytics query `Order.session` | [ ] Open |
| [BUG-021](#bug-021-concurrent-menu-image-update-cleanup-race) | **Minor** | Menu / Storage | Concurrent image replacements can delete an image that another request just restored | [ ] Open |
| [BUG-022](#bug-022-couponvalidator-accepts-impossible-iso-datetime-strings) | **Minor** | Validation / Coupons | `"2027-02-31T00:00:00Z"` bypasses `isPlainDate` and silently rolls over to `2027-03-03` | [ ] Open |
| [BUG-023](#bug-023-loginlimiter-runs-before-protectadmin-on-change-password) | **Minor** | Auth / Rate Limiting | Shares the `10/15m` IP bucket with `/login`; unauthenticated calls can lock out logins | [ ] Open |
| [BUG-024](#bug-024-no-magic-byte-verification-on-image-uploads) | **Minor** | Security / Uploads | `upload.js` trusts client-supplied `file.mimetype` instead of inspecting file bytes | [ ] Open |
| [BUG-025](#bug-025-changepassword-missing-null-admin-guard) | **Minor** | Auth | Crashes with `500` if the admin is deleted between `protectAdmin` and `Admin.findById` | [ ] Open |
| [BUG-026](#bug-026-bcrypt-72-byte-truncation-and-seedadmin-max-length) | **Minor** | Auth / Validation | Checks UTF-16 `.length` instead of UTF-8 byte length; `seedAdmin.js` omits max length | [ ] Open |
| [BUG-027](#bug-027-duplicate-menuitemid-lines-bypass-max-20-per-order) | **Minor** | Validation / Orders | Repeating the same `menuItemId` on multiple lines allows up to 600 units in one order | [ ] Open |
| [BUG-028](#bug-028-no-pertablelimiter-on-bill-and-coupon-routes) | **Minor** | Rate Limiting | `/me/coupon`, `/me/request-bill`, `/me/cancel-bill`, `/me/pay-at-counter` lack per-table throttling | [ ] Open |
| [BUG-029](#bug-029-cloudinaryimage-regex-ignores-cloud-name-and-query-strings) | **Minor** | Storage | Matches another Cloudinary account's URL and fails to match URLs containing `?` query strings | [ ] Open |
| [BUG-030](#bug-030-payonlinemandatory-ignores-missing-razorpay-webhook-secret) | **Minor** | Settings / Payments | Allows enabling mandatory online payment even when `RAZORPAY_WEBHOOK_SECRET` is unset | [ ] Open |
| [BUG-031](#bug-031-env-parsing-edge-cases-and-weak-placeholder-blocklist) | **Minor** | Config | Whitespace `CLIENT_URL` leaves `env.clientUrl` undefined; `TRUST_PROXY=true` becomes `0`; only 4 placeholders blocked | [ ] Open |
| [BUG-032](#bug-032-phone-validation-rejects-international-numbers) | **Minor** | Validation / Sessions | Only accepts 10-digit Indian mobile numbers starting with `6-9` | [ ] Open |
| [BUG-033](#bug-033-unrestricted-billprefix-characters) | **Minor** | Validation / PDF | Accepts `/`, `\`, spaces, and non-Latin characters in `billPrefix` | [ ] Open |
| [BUG-034](#bug-034-phone-only-session-rejoin-trade-off) | **Minor** | Auth / Sessions | Anyone with `qrToken` and another diner's phone receives a token for that guest | [ ] Open |
| [BUG-035](#bug-035-verifyrazorpaypayment-null-session-dereference) | **Minor** | Payments | Crashes with `500` if `outcome === "already"` and `session` is `null` | [ ] Open |
| [BUG-036](#bug-036-sync-pdf-render-errors-after-headers-sent) | **Minor** | PDF / Error Handling | If `renderBillPdf()` throws after `doc.pipe(res)`, `errorHandler` hits `ERR_HTTP_HEADERS_SENT` | [ ] Open |
| [BUG-037](#bug-037-pdf-layout-quirks-on-long-bills-and-long-names) | **Minor** | PDF | Reserves 200pt on every page of a long bill; 80-char restaurant name can overlap `Table N` on QR PDF | [ ] Open |
| [BUG-038](#bug-038-createcoupon-does-not-clear-maxdiscount-for-flat-coupons) | **Minor** | Coupons | Unlike `updateCoupon()`, `flat` coupons can store an unused `maxDiscount` on create | [ ] Open |
| [BUG-039](#bug-039-getorcreatepayment-32s-wait-window-is-short) | **Minor** | Payments | `8 x 400ms` (`3.2s`) returns `409` if Razorpay takes slightly longer than 3.2s to respond | [ ] Open |
| [BUG-040](#bug-040-gettopitems-nondeterministic-name-and-isveg) | **Minor** | Analytics | Unsorted `orders` query makes dish name/veg label depend on DB order after edits | [ ] Open |
| [BUG-041](#bug-041-admin-list-endpoint-pagination-and-sort-gaps) | **Minor** | Admin APIs | `getSessions` silently defaults unknown status & lacks pagination meta/`closedAt`; `getOrders` lacks pagination & mixed sort; `getPaymentsToReview` capped at 100 | [ ] Open |
| [BUG-042](#bug-042-db-listeners-and-cloudinary-upload-timeout-missing) | **Minor** | Ops / Resilience | `db.js` lacks `error`/`disconnected` listeners; `upload_stream` has no timeout | [ ] Open |
| [BUG-043](#bug-043-minor-schema-constraints-indexes-and-round2-extreme-edge) | **Minor** | DB / Utils | Missing unique/range constraints & indexes (`billNumber`, `CouponUsage`, `usedCount`, `prepTime`, `Session {status,createdAt}`); `round2(1e21) === 0` | [ ] Open |
| [BUG-044](#bug-044-counter-payment-record-silently-dropped-on-db-error) | **Minor** | Payments / Analytics | If `Payment.create()` throws inside `safely()`, session stays `paid` and analytics split diverges | [ ] Open |
| [BUG-045](#bug-045-zero-price-only-order-deadlock) | **Minor** | Billing / Payments | A session with only Rs. 0 items can be frozen, then both `payAtCounter` and `markPaid` reject it | [ ] Open |
| [BUG-046](#bug-046-missing-test-suite-and-legacy-multer-1x) | **Minor** | Testing / Dependencies | No automated tests in `package.json`; `multer` is on `1.4.5-lts.2` (offline, unaudited) | [ ] Open |

---

## Major Bugs

### BUG-001: `settleSession()` has no `billVersion` or total guard
- **Severity:** Major
- **Files:**
  - `backend/src/utils/payment.js:51-61`
  - `backend/src/utils/onlinePayment.js:89-97`
  - `backend/src/controllers/adminSessionController.js:139-143`
- **What's wrong:** Both `confirmOnlinePayment` and `markPaid` validate `billSnapshot` in memory, then call `settleSession()`, which claims the session using only `{ _id: session._id, status: "bill_requested", paymentStatus: "unpaid" }`.
- **Impact:** If a coupon changes or an order is cancelled (triggering `refreshFrozenBill`) between the check and `settleSession()`, the session can be marked `paid` at the **new** total while Razorpay charged the **old** amount — or an empty Rs. 0 bill (all orders cancelled) can be settled, burning an invoice number.
- **Fix:** Pass `expectedBillVersion` (and/or `expectedTotal`) into `settleSession()` and include it in the `Session.findOneAndUpdate` filter.
- [ ] Fixed

### BUG-002: Global `/api` rate limit blocks shared restaurant Wi-Fi
- **Severity:** Major
- **File:** `backend/src/app.js:68-77`
- **What's wrong:** Although order and payment routes switched to `perTableLimiter`, a global `rateLimit` of `300` requests / 15 min **per IP** runs ahead of all `/api/*` routes (menu, sessions, orders, bills, payments, and admin dashboards).
- **Impact:** Roughly 25–30 tables on the same restaurant Wi-Fi IP making ~10 calls each in 15 minutes will hit HTTP `429` for everyone, including kitchen and staff screens.
- **Fix:** Raise the global per-IP cap significantly or split limits so authenticated customer/admin routes key by `sessionId` / `adminId` rather than IP.
- [ ] Fixed

### BUG-003: Graceful shutdown still hangs 10s and exits with code `1`
- **Severity:** Major
- **File:** `backend/src/server.js:41-46`
- **What's wrong:** `await closeSocket()` runs **before** `httpServer.closeIdleConnections?.()`. **Verified** in `backend/node_modules/socket.io/dist/index.js`: `io.close()` calls `this.httpServer.close(...)` internally and waits for open HTTP keep-alive connections to drain before invoking its callback.
- **Impact:** Any idle browser keep-alive connection keeps `closeSocket()` hanging until the 10-second safety timer kills the process with exit code `1`.
- **Fix:** Call `httpServer.closeIdleConnections?.()` **before** `await closeSocket()`, and call `httpServer.closeAllConnections?.()` in the fallback timer.
- [ ] Fixed

### BUG-004: Kitchen order cancellation has two TOCTOU races
- **Severity:** Major
- **File:** `backend/src/controllers/kitchenController.js:79-109`
- **What's wrong:**
  1. Line `80` reads `session.status`, then line `88` cancels the `Order`. A concurrent payment or walkout close can finish between those two queries, leaving a cancelled order on a `paid`/`closed` session (breaking PDF invoice totals and analytics).
  2. `billVersion` is incremented on line `107` **after** the order is already marked `cancelled` on line `88`, creating a window where `freezeBill()` or `closeSession()` commits with an outdated total without seeing a version bump.
- **Impact:** Mismatched invoices, stale frozen bills, or wrong walkout amounts under concurrent activity.
- **Fix:** Use a MongoDB transaction (supported on Atlas) to verify `session.status`, cancel the order, and `$inc` `billVersion` atomically.
- [ ] Fixed

### BUG-005: `supersedeOpenOnlinePayments()` race and missing call sites
- **Severity:** Major
- **Files:**
  - `backend/src/controllers/billController.js:85-90`, `backend/src/controllers/billController.js:120-129`
  - `backend/src/utils/billing.js:172-202`
  - `backend/src/controllers/adminSessionController.js:194-206`
- **What's wrong:**
  1. In `saveCoupon`, `Session.findOneAndUpdate` updates the total first, then `supersedeOpenOnlinePayments()` marks **all** `status: "created"` Razorpay payments as `failed` without filtering by `amount: { $ne: bill.total }`. A new Razorpay payment started in between gets killed immediately.
  2. `applyCoupon` and `removeCoupon` supersede open payments even when nothing changed (e.g., calling `DELETE /me/coupon` when no coupon is applied).
  3. Conversely, `refreshFrozenBill()` (when kitchen cancels an item) and `closeSession()` (closing a `bill_requested` table) **never** call `supersedeOpenOnlinePayments()`, leaving stale open Razorpay payment records.
- **Fix:** Pass `amount: { $ne: newTotal }` when superseding for a changed bill, skip no-op coupon calls, and call `supersedeOpenOnlinePayments()` in `refreshFrozenBill()` and `closeSession()`.
- [ ] Fixed

### BUG-006: `createRazorpayOrder()` stale bill and 30s placeholder race
- **Severity:** Major
- **File:** `backend/src/controllers/paymentController.js:47-73`, `backend/src/controllers/paymentController.js:88-103`
- **What's wrong:**
  1. Between `protectCustomer` loading `req.customerSession` and creating the Razorpay order, the bill may be modified, cancelled, or paid; line `103` also updates `payPreference: "online"` unconditionally.
  2. If `razorpay.orders.create()` takes longer than `STALE_PLACEHOLDER_MS` (`30s`), another concurrent request deletes the placeholder. The first request then creates a live Razorpay order and fails with `DocumentNotFoundError` on `placeholder.save()` (**verified** in `mongoose/lib/model.js`), while the second creates a **duplicate** Razorpay order.
- **Fix:** Re-verify `{ status: "bill_requested", paymentStatus: "unpaid", "billSnapshot.total": total }` right before calling Razorpay and before setting `payPreference`. Handle `DocumentNotFoundError` and lengthen/lease the placeholder instead of unconditionally deleting at 30s.
- [ ] Fixed

### BUG-007: `refreshFrozenBill()` silently drops after 5 retries and hides stripped coupons
- **Severity:** Major
- **File:** `backend/src/utils/billing.js:172-194`
- **What's wrong:** If all 5 optimistic-lock retries fail under concurrent updates, the function silently returns with a **stale frozen bill** (no log, no error). Also, if a coupon expires or hits its limit when an order is cancelled and `refreshFrozenBill` recalculates the bill, it strips `couponCode` without emitting `couponProblem` to the customer or staff.
- **Fix:** Log/alert (or retry via queue/transaction) when retries exhaust, and include `couponProblem` in the `bill:updated` socket payload.
- [ ] Fixed

### BUG-008: Coupon `perUserLimit` not enforced atomically at settlement
- **Severity:** Major
- **File:** `backend/src/utils/payment.js:84-112`
- **What's wrong:** `usageLimit` is now incremented atomically, but `perUserLimit` is only checked before payment in `findUsableCoupon()`. Two tables using the same phone number and paying concurrently can both redeem a `perUserLimit: 1` coupon.
- **Fix:** Enforce per-user coupon redemption inside a MongoDB transaction at settlement, and add a unique index on `{ coupon: 1, session: 1 }` on `CouponUsage`.
- [ ] Fixed

### BUG-009: Duplicate `clientRequestId` can return `200` for a rolled-back order
- **Severity:** Major
- **File:** `backend/src/controllers/orderController.js:104-140`
- **What's wrong:** In the 3-step save, step (a) links `orderId` to `session.orders`, step (b) inserts the `Order`, and step (c) re-checks `status: "active"`. If a duplicate request arrives between (b) and (c) while `requestBill` flips the session to `bill_requested`, `findPlacedOrder()` sees the linked order and returns `200 "Order already placed"` — and moments later step (c) unlinks and **deletes** it. Also, a crash between (b) and (c) during a concurrent `freezeBill` can leave a cooked order on a `bill_requested` session that is not included in `billSnapshot`.
- **Fix:** Wrap order creation and session linking in a MongoDB transaction.
- [ ] Fixed

### BUG-010: Revoked or password-changed admins keep live WebSocket access
- **Severity:** Major
- **Files:**
  - `backend/src/socket/index.js:31-37`
  - `backend/src/controllers/adminUserController.js:60-64`
  - `backend/src/controllers/authController.js:59-63`
- **What's wrong:** Socket `authenticate()` checks `admin.isActive` for `type === "admin"`, but never checks `admin.passwordChangedAt` (unlike `protectAdmin` in `backend/src/middleware/authAdmin.js:31`). Disabling an admin or resetting/changing a password also never disconnects already-open sockets in the `admins` room, so they keep receiving live orders, payments, and customer phone numbers.
- **Fix:** Mirror the `passwordChangedAt` check in `authenticate()`, store `socket.data.adminId`, and disconnect that admin's sockets on disable/password change.
- [ ] Fixed

### BUG-011: `getPublicSettings()` can lock out UI payments when Razorpay is disabled
- **Severity:** Major
- **Files:**
  - `backend/src/controllers/publicController.js:66-68`
  - `backend/src/controllers/billController.js:179-181`
- **What's wrong:** `payAtCounter()` correctly ignores `payOnlineMandatory` when `isRazorpayConfigured` is `false`, but `GET /api/settings/public` still sends `payOnlineMandatory: true` alongside `onlinePaymentsEnabled: false`. A frontend obeying those flags hides both payment buttons.
- **Fix:** Return `payOnlineMandatory: Boolean(s.payOnlineMandatory && isRazorpayConfigured)`.
- [ ] Fixed

---

## Minor Bugs & Hardening Issues

### Concurrency & Data Integrity

#### BUG-012: Last-owner TOCTOU race in `updateAdminUser`
- **File:** `backend/src/controllers/adminUserController.js:53-57`
- **Issue:** Two active owners disabling/demoting each other simultaneously can both observe `others === 1` and leave **zero** active owners.
- **Fix:** Perform the check and update inside a transaction or maintain an atomic owner guard.
- [ ] Fixed

#### BUG-013: `deleteTable` TOCTOU race
- **File:** `backend/src/controllers/tableController.js:30-38`
- **Issue:** Checks `table.status !== "free"` then calls `deleteOne()`. A customer can claim the table in between, leaving a live session pointing to a deleted table.
- **Fix:** Replace with `Table.findOneAndDelete({ _id: req.params.id, status: "free", currentSession: null })`.
- [ ] Fixed

#### BUG-014: Category delete and menu-item create/update race
- **Files:** `backend/src/controllers/categoryController.js:49-57`, `backend/src/controllers/menuItemController.js:14-17`
- **Issue:** Creating or updating a dish while its category is being deleted can leave an orphaned `category` reference.
- **Fix:** Use a transaction around category deletion and item-count check (or soft-delete categories).
- [ ] Fixed

#### BUG-015: `resolvePayment` concurrent overwrite race
- **File:** `backend/src/controllers/adminPaymentController.js:47-56`
- **Issue:** Concurrent resolves both read `needsReview: true` and overwrite each other's `note`.
- **Fix:** Use an atomic `findOneAndUpdate({ _id, needsReview: true }, ...)` (or include the old `note` condition / append with an aggregation update).
- [ ] Fixed

#### BUG-016: `saveCoupon` misses `billVersion` on `active` sessions and returns stale code
- **File:** `backend/src/controllers/billController.js:79-83`, `backend/src/controllers/billController.js:116`
- **Issue:** Doesn't increment `billVersion` when `session.status === "active"`, doesn't guard `if (!fresh)`, and returns hardcoded `coupon.code` instead of `fresh.couponCode`.
- **Fix:** Always `$inc: { billVersion: 1 }` in `saveCoupon`, guard `!fresh`, and return `fresh.couponCode`.
- [ ] Fixed

#### BUG-017: `payPreference` not updated when reusing an existing Razorpay order
- **File:** `backend/src/controllers/paymentController.js:99-103`
- **Issue:** Switching back from `counter` to `online` when a `created` Razorpay order already exists leaves `payPreference: "counter"`, and no admin socket event is emitted.
- **Fix:** Always update `payPreference: "online"` (only while `bill_requested` and `unpaid`) when different, and optionally notify `admins`.
- [ ] Fixed

#### BUG-018: `markPaid()` leaves table status stale if `settleSession()` returns `409`
- **File:** `backend/src/controllers/adminSessionController.js:132-146`
- **Issue:** If `freezeBill()` transitions an `active` session to `bill_requested` and `settleSession()` then fails to claim it, `session.status` stays `bill_requested` while `table.status` remains `occupied`.
- **Fix:** Sync `table.status` to `bill_requested` (or wrap `freezeBill` + `settleSession` in a transaction).
- [ ] Fixed

#### BUG-019: Orphaned empty `active` session if crash before cleanup
- **File:** `backend/src/controllers/sessionController.js:47-59`
- **Issue:** A crash between `Session.create()` and `Session.deleteOne()` after losing a table-claim race leaves an empty `active` session that inflates `openTables` and shows forever in `?status=unpaid`.
- **Fix:** Use a transaction or periodically clean up empty `active` sessions with `customers: []`.
- [ ] Fixed

#### BUG-020: Inconsistent order queries (`session.orders` vs `Order.session`)
- **Files:**
  - Queries `session.orders`: `backend/src/utils/billing.js:19`, `backend/src/utils/billPdf.js:31`
  - Queries `Order.session`: `backend/src/utils/sessionView.js:14`, `backend/src/controllers/kitchenController.js:49`, `backend/src/controllers/adminSessionController.js:50`, `backend/src/controllers/analyticsController.js:33`
- **Issue:** Different subsystems read from different linkage sources, which can diverge if an order is ever unlinked or partially created.
- **Fix:** Standardize reads on a single source once order creation runs inside a transaction (see [BUG-009](#bug-009-duplicate-clientrequestid-can-return-200-for-a-rolled-back-order)).
- [ ] Fixed

#### BUG-021: Concurrent menu image update cleanup race
- **File:** `backend/src/controllers/menuItemController.js:53-61`
- **Issue:** Concurrent image replacements (`img1 -> img2` and `img2 -> img1`) can delete an image that another request just restored.
- **Fix:** Use `findByIdAndUpdate(..., { new: false })` to capture the exact previous image atomically before deleting, or defer deletion via cleanup job.
- [ ] Fixed

### Validation, Security & Auth

#### BUG-022: `couponValidator` accepts impossible ISO datetime strings
- **File:** `backend/src/validators/couponValidator.js:13-23`
- **Issue:** Plain `YYYY-MM-DD` strings are validated, but ISO datetimes bypass `isPlainDate`. **Verified:** `"2027-02-31T00:00:00Z"` passes and silently rolls over to `2027-03-03T00:00:00.000Z`.
- **Fix:** Also validate the `YYYY-MM-DD` calendar portion of ISO datetime strings (or accept plain `YYYY-MM-DD` dates only).
- [ ] Fixed

#### BUG-023: `loginLimiter` runs before `protectAdmin` on `/change-password`
- **File:** `backend/src/routes/authRoutes.js:26`
- **Issue:** Shares the `10/15m` per-IP bucket with `/login`, so unauthenticated hits to `/change-password` can lock out legitimate logins on the same IP.
- **Fix:** Place `protectAdmin` before rate limiting on `/change-password` and use a separate limiter keyed by `req.admin._id`.
- [ ] Fixed

#### BUG-024: No magic-byte verification on image uploads
- **File:** `backend/src/middleware/upload.js:12-15`
- **Issue:** Trusts the client-supplied `file.mimetype` header (relies on Cloudinary to reject disguised non-image files).
- **Fix:** Inspect the buffer's magic bytes (JPEG/PNG/WebP/GIF) before uploading to Cloudinary.
- [ ] Fixed

#### BUG-025: `changePassword` missing null-admin guard
- **File:** `backend/src/controllers/authController.js:51-52`
- **Issue:** Crashes with `500` if the account is deleted between `protectAdmin` and `Admin.findById`.
- **Fix:** Check `if (!admin) throw new ApiError(401, ...)`.
- [ ] Fixed

#### BUG-026: Bcrypt 72-byte truncation and `seedAdmin` max length
- **Files:** `backend/src/validators/authValidator.js:13`, `backend/src/scripts/seedAdmin.js:13`
- **Issue:** Validates UTF-16 `.length` rather than UTF-8 byte length. **Verified** with `bcryptjs`: 18 emoji (36 chars, 72 bytes) + `"AAAA"` matches + `"BBBB"`. `seedAdmin.js` also lacks a max-length check.
- **Fix:** Check `Buffer.byteLength(password, "utf8") <= 72` in both places.
- [ ] Fixed

#### BUG-027: Duplicate `menuItemId` lines bypass `max: 20` per order
- **File:** `backend/src/validators/orderValidator.js:15`
- **Issue:** Repeating the same `menuItemId` on multiple lines allows up to 600 units in a single order (`30` lines × `20`).
- **Fix:** Enforce a combined per-dish quantity cap (or reject/merge duplicate `menuItemId` entries).
- [ ] Fixed

#### BUG-028: No `perTableLimiter` on bill and coupon routes
- **File:** `backend/src/routes/sessionRoutes.js:39-44`
- **Issue:** `/me/coupon`, `/me/request-bill`, `/me/cancel-bill`, and `/me/pay-at-counter` lack per-table throttling.
- **Fix:** Add `perTableLimiter` middleware to these routes.
- [ ] Fixed

#### BUG-029: `cloudinaryImage` regex ignores cloud name and query strings
- **File:** `backend/src/utils/cloudinaryImage.js:10`
- **Issue:** **Verified** that it matches `https://res.cloudinary.com/other-account/image/upload/v1/scandine/menu/abc123.jpg` and fails to match URLs containing `?` query strings (e.g., `?v=2`).
- **Fix:** Match against `env.cloudinaryCloudName` (escaped) and allow optional query strings.
- [ ] Fixed

#### BUG-030: `payOnlineMandatory` ignores missing `RAZORPAY_WEBHOOK_SECRET`
- **File:** `backend/src/controllers/settingsController.js:19-21`
- **Issue:** Allows enabling mandatory online payment even when `RAZORPAY_WEBHOOK_SECRET` is unset (closed-tab payments won't auto-confirm).
- **Fix:** Require (or warn on) missing `RAZORPAY_WEBHOOK_SECRET` before enabling `payOnlineMandatory`.
- [ ] Fixed

#### BUG-031: `env.js` parsing edge cases and weak placeholder blocklist
- **Files:** `backend/src/config/env.js:21-46`, `backend/src/utils/qr.js:10`
- **Issue:** **Verified** `CLIENT_URL=" , "` leaves `env.clientUrl === undefined`, crashing `qr.js`. `TRUST_PROXY=true` evaluates via `Number("true")` to `NaN` and silently becomes `0`. `PLACEHOLDER_SECRETS` only blocks 4 exact strings.
- **Fix:** Throw (or fall back to default) when `clientUrls.length === 0`, parse boolean `TRUST_PROXY` explicitly or reject non-numeric values, and broaden secret strength checks.
- [ ] Fixed

#### BUG-032: Phone validation rejects international numbers
- **File:** `backend/src/validators/sessionValidator.js:15`
- **Issue:** Only accepts 10-digit Indian mobile numbers starting with `6–9` (fine if India-only; note `.env.example` shows `+15555555555`).
- **Fix:** Confirm whether India-only is intended; otherwise relax to E.164 or country-configurable validation.
- [ ] Fixed

#### BUG-033: Unrestricted `billPrefix` characters
- **File:** `backend/src/validators/settingsValidator.js:25`
- **Issue:** Accepts `/`, `\`, spaces, and non-Latin characters (stripped in download filenames, rendered as `?` in PDFs).
- **Fix:** Restrict `billPrefix` with a regex like `/^[A-Za-z0-9_-]+$/`.
- [ ] Fixed

#### BUG-034: Phone-only session rejoin trade-off
- **File:** `backend/src/controllers/sessionController.js:79-83`
- **Issue:** Anyone holding a table's `qrToken` and another diner's phone number receives a customer token for that guest (name is ignored).
- **Fix:** Acknowledge as an intentional UX trade-off for no-signup QR dining, or require an extra short table PIN / join code if stricter isolation is needed.
- [ ] Fixed

### Error Handling, PDFs, Config & Maintainability

#### BUG-035: `verifyRazorpayPayment` null `session` dereference
- **File:** `backend/src/controllers/paymentController.js:168`
- **Issue:** If `result.outcome === "already"` and `session` is `null`, accessing `session.paymentStatus` throws `TypeError` (`500`).
- **Fix:** Guard `if (!session)` and return a clean `404`/`409`.
- [ ] Fixed

#### BUG-036: Sync PDF render errors after headers sent
- **File:** `backend/src/controllers/ebillController.js:35-42`
- **Issue:** If `renderBillPdf()` throws synchronously after `doc.pipe(res)` starts streaming, `errorHandler` attempts to send JSON and hits `ERR_HTTP_HEADERS_SENT`.
- **Fix:** Catch synchronous render errors, destroy `res`, and log instead of forwarding to `errorHandler` once headers are sent.
- [ ] Fixed

#### BUG-037: PDF layout quirks on long bills and long names
- **Files:** `backend/src/utils/billPdf.js:158-161`, `backend/src/controllers/tableController.js:98-101`
- **Issue:** `bottomLimit` reserves `200pt` on *every* page, leaving the bottom third of intermediate pages blank on long bills. On the QR PDF, an 80-character `restaurantName` at `fontSize(26)` can wrap into `Table N` at fixed `y = 150`.
- **Fix:** Only reserve totals space when near the end of the item loop (or tighten spacing), and measure/position `Table N` relative to `doc.y`.
- [ ] Fixed

#### BUG-038: `createCoupon` does not clear `maxDiscount` for `flat` coupons
- **File:** `backend/src/controllers/couponController.js:25-29`
- **Issue:** Unlike `updateCoupon()`, `flat` coupons can persist an unused `maxDiscount` on creation.
- **Fix:** Set `maxDiscount: null` when `type === "flat"` in `createCoupon` as well.
- [ ] Fixed

#### BUG-039: `getOrCreatePayment` `3.2s` wait window is short
- **File:** `backend/src/controllers/paymentController.js:40-50`
- **Issue:** `8 × 400ms` (`3.2s`) returns `409` if Razorpay takes slightly longer than 3.2s to respond to the first tap.
- **Fix:** Increase wait attempts/backoff modestly (e.g., up to ~8–10s).
- [ ] Fixed

#### BUG-040: `getTopItems` nondeterministic dish `name` and `isVeg`
- **File:** `backend/src/controllers/analyticsController.js:126-136`
- **Issue:** The `orders` query has no `.sort()`, so if a dish is renamed or toggled veg/non-veg mid-range, the displayed label depends on DB order.
- **Fix:** Sort by `createdAt: -1` (latest first) or enrich from current `MenuItem` records.
- [ ] Fixed

#### BUG-041: Admin list endpoint pagination and sort gaps
- **Files:**
  - `backend/src/controllers/adminSessionController.js:33-45`
  - `backend/src/controllers/kitchenController.js:49-52`
  - `backend/src/controllers/adminPaymentController.js:16-20`
- **Issue:**
  - `getSessions`: unknown `?status=` silently defaults to `"unpaid"`; omits `total`/`page`/`limit` pagination metadata and `closedAt`; `unpaid` sorts by `createdAt` instead of `billRequestedAt`.
  - `getOrders`: no pagination; mixed `?status=placed,served` sets `isHistory = false` and returns the oldest `served` orders.
  - `getPaymentsToReview`: hardcoded `.limit(100)` with no pagination or `{ needsReview: 1, createdAt: -1 }` index.
- **Fix:** Validate `?status=`, add pagination metadata & `closedAt`, separate live vs history sort/pagination, and add the review index.
- [ ] Fixed

#### BUG-042: `db.js` listeners and Cloudinary upload timeout missing
- **Files:** `backend/src/config/db.js:8`, `backend/src/controllers/uploadController.js:21-30`
- **Issue:** `db.js` attaches no `error` / `disconnected` listeners after startup; `upload_stream` configures no timeout.
- **Fix:** Add connection lifecycle listeners in `db.js` and pass a `timeout` option to Cloudinary `upload_stream`.
- [ ] Fixed

#### BUG-043: Minor schema constraints, indexes, and `round2` extreme edge
- **Files:** `backend/src/models/Session.js`, `backend/src/models/Coupon.js`, `backend/src/models/CouponUsage.js`, `backend/src/models/MenuItem.js`, `backend/src/models/Payment.js`, `backend/src/utils/money.js:8-11`
- **Issue:**
  - `Session.billNumber` lacks a unique partial index.
  - `Session` lacks `{ status: 1, createdAt: -1 }` for filtered listing.
  - `CouponUsage` lacks a unique `{ coupon: 1, session: 1 }` index.
  - `Coupon.usedCount` and `MenuItem.prepTime` lack `min: 0`.
  - `Payment` lacks `{ needsReview: 1, createdAt: -1 }`.
  - **Verified:** `round2(1e21)` returns `0` (harmless for realistic bills).
- **Fix:** Add the missing schema indexes/constraints; guard scientific-notation inputs in `round2` if desired.
- [ ] Fixed

#### BUG-044: Counter payment record silently dropped on DB error
- **File:** `backend/src/utils/payment.js:64-74`
- **Issue:** If `Payment.create()` throws inside `safely()`, the session remains `paid` with no `Payment` record and analytics `paymentSplit` won't sum to `totals.revenue`.
- **Fix:** Emit an admin alert (or persist inside a MongoDB transaction alongside claiming the session).
- [ ] Fixed

#### BUG-045: Zero-price-only order deadlock
- **Files:** `backend/src/utils/billing.js:136-138`, `backend/src/controllers/billController.js:173-175`, `backend/src/controllers/adminSessionController.js:139-141`
- **Issue:** If a dish has `price: 0` and is the only item ordered, `freezeBill()` allows freezing (`chargeableCount === 1`), while `payAtCounter()` and `markPaid()` both reject it because `billSnapshot.subtotal <= 0`.
- **Fix:** Disallow `price: 0` if not intended, or allow settling complimentary `chargeableCount > 0` bills cleanly (or treat them as closable by staff).
- [ ] Fixed

#### BUG-046: Missing test suite and legacy `multer` `1.x`
- **File:** `backend/package.json`
- **Issue:** No automated test suite exists (only `dev`, `start`, `seed:admin`, `seed:demo` scripts). Installed `multer` is `1.4.5-lts.2` (legacy `1.x` line; `npm audit` could not be run offline).
- **Fix:** Run `npm audit` when online, plan upgrading `multer`, and add integration tests covering billing, payments, webhooks, and concurrency races.
- [ ] Fixed

---

## Already Fixed From Previous Audit (2026-12-29)

The following items from the prior `BUG.md` are now fixed in the current codebase:
- `Payment.razorpayPaymentId` / `razorpayOrderId` partial unique indexes (and open `{ session, amount }` partial index) in `Payment.js`.
- Razorpay webhook `order_id`, `currency`, `status`, `!session`, `11000`, and duplicate captured payment (`extra` review doc) handling.
- `verifyRazorpayPayment()` capture-status verification via `razorpay.payments.fetch()`.
- `razorpaySignature.js` strict 64-char hex regex check.
- `getSessions()` `amountDue` fix for zero-total frozen bills and `unpaidAmount` field.
- `cancelBill()` resets `payPreference: null`.
- `findOrCreateOpenSession()` checks `!table`, `isActive: true`, and emits `table:statusChanged`.
- `Settings` singleton unique partial index.
- `httpUrl()` validation, raster `ALLOWED_TYPES` filter in `upload.js`, and ObjectId regex on `getMenuItems` `category`.
- Admin user management APIs, `change-password`, `passwordChangedAt` HTTP check, and required `SEED_ADMIN_PASSWORD`.
- `JWT_SECRET` production length/placeholder check and explicit `HS256` algorithm enforcement.
- `toPdfText()` sanitization on QR PDF, `doc.on("error")` handlers, counter mode labels on bill PDF, and long label shortening.
- `docker-compose.yml` pins `NODE_ENV: production`, `PORT: 5000`, and supports `DOCKER_MONGO_URI`.
- `Session` `{ status, paidAt }` / `{ status, closedAt }` indexes and Cloudinary image cleanup helper.
- `/api/health` moved above the global rate limiter; multi-origin `CLIENT_URL` support added.
- `analyticsController.js` `?limit=0` fix and documented cross-midnight hourly bucketing.
- `round2()` fixed for normal amounts (e.g. `round2(35.855) === 35.86`).

---

## Recommended Fix Order
1. **Fix first (correctness & uptime):** BUG-001, BUG-002, BUG-003, BUG-004, BUG-005, BUG-006.
2. **Fix next (auth, coupons & order atomicity):** BUG-007, BUG-008, BUG-009, BUG-010, BUG-011.
3. **Then minor hardening & tests:** BUG-012 through BUG-046, prioritizing TOCTOU fixes (BUG-012–015), `couponValidator` ISO date fix (BUG-022), `loginLimiter` order (BUG-023), `env.js` validation (BUG-031), and automated integration tests (BUG-046).
