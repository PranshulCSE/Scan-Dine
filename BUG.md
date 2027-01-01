# ScanDine Backend Bug & Issue Report

Audit dates: **2026-12-30** (audit) · **2027-01-01** (re-check & remaining fixes)  
Scope: Entire `backend/` codebase (`backend/src/`, `backend/tests/`, `package.json`, `Dockerfile`, `docker-compose.yml`, `.env.example`).

> **Verification (2027-01-01):**
> - All `.js` files under `backend/src/` and `backend/tests/` pass `node --check`.
> - `npm --prefix backend test` passes **7/7** tests (`node --test`, zero extra dependencies).
> - Fixes avoid mandatory multi-document MongoDB transactions so standalone `mongo:7` in `docker-compose.yml` continues working alongside MongoDB Atlas. Items whose *only* remaining gap is a replica-set transaction are marked `Partial (Replica Set)`.

---

## Summary Table

| ID | Severity | Area | Short Summary | Status |
|---|---|---|---|---|
| [BUG-001](#bug-001-settlesession-has-no-billversion-or-total-guard) | **Major** | Payments / Billing | `settleSession()` now checks `billVersion` atomically | [x] Fixed |
| [BUG-002](#bug-002-global-api-rate-limit-blocks-shared-restaurant-wi-fi) | **Major** | Rate Limiting | Global `/api` DoS floor raised to `10000/15m`; per-table limiters cover reads & writes | [x] Fixed |
| [BUG-003](#bug-003-graceful-shutdown-still-hangs-10s-and-exits-with-code-1) | **Major** | Server / Realtime | `closeIdleConnections?.()` runs before `closeSocket()`; fallback calls `closeAllConnections?.()` | [x] Fixed |
| [BUG-004](#bug-004-kitchen-order-cancellation-has-two-toctou-races) | **Major** | Kitchen / Billing | Bumps `billVersion` before cancel + post-cancel `Session.exists` rollback before emitting | [~] Partial (Replica Set) |
| [BUG-005](#bug-005-supersedeopenonlinepayments-race-and-missing-call-sites) | **Major** | Billing / Payments | `keepAmount` filter, `refreshFrozenBill`/`closeSession` calls, and no-op coupon skips added | [x] Fixed |
| [BUG-006](#bug-006-createrazorpayorder-stale-bill-and-30s-placeholder-race) | **Major** | Payments | `90s` placeholder TTL, pre-Razorpay bill re-check, `matchedCount` guard, conditional `payPreference` | [x] Fixed |
| [BUG-007](#bug-007-refreshfrozenbill-silently-drops-after-5-retries-and-hides-stripped-coupons) | **Major** | Billing / Realtime | Emits `couponProblem`; logs and emits `bill:refreshFailed` after 5 failed retries | [x] Fixed |
| [BUG-008](#bug-008-coupon-peruserlimit-not-enforced-atomically-at-settlement) | **Major** | Coupons | Unique `{ coupon, session }` index + post-insert `coupon:limitExceeded` alert (no tx) | [~] Partial (Replica Set) |
| [BUG-009](#bug-009-duplicate-clientrequestid-can-return-200-for-a-rolled-back-order) | **Major** | Orders / Billing | Combined active+linked check in `findPlacedOrder()`; crash atomicity needs replica-set tx | [~] Partial (Replica Set) |
| [BUG-010](#bug-010-revoked-or-password-changed-admins-keep-live-websocket-access) | **Major** | Auth / Realtime | Socket auth checks `passwordChangedAt`; `disconnectAdmin()` on disable/password/role change | [x] Fixed |
| [BUG-011](#bug-011-getpublicsettings-can-lock-out-ui-payments-when-razorpay-is-disabled) | **Major** | Settings / Public API | Returns `Boolean(s.payOnlineMandatory && isRazorpayConfigured)` | [x] Fixed |
| [BUG-012](#bug-012-last-owner-toctou-race-in-updateadminuser) | **Minor** | Admin Users | Post-save owner check + full rollback (`role`, `isActive`, `passwordHash`, `passwordChangedAt`) | [x] Fixed |
| [BUG-013](#bug-013-deletetable-toctou-race) | **Minor** | Tables | Atomic `Table.findOneAndDelete({ _id, status: "free", currentSession: null })` | [x] Fixed |
| [BUG-014](#bug-014-category-delete-and-menu-item-createupdate-race) | **Minor** | Menu | Post-mutation rollback guards in both `menuItemController.js` and `categoryController.js` | [x] Fixed |
| [BUG-015](#bug-015-resolvepayment-concurrent-overwrite-race) | **Minor** | Payments | Atomic pipeline `findOneAndUpdate` using `$literal` for `req.admin.name` and `req.body.note` | [x] Fixed |
| [BUG-016](#bug-016-savecoupon-misses-billversion-on-active-sessions-and-returns-stale-code) | **Minor** | Coupons / Billing | Always bumps `billVersion`, uses returned `updated` doc with `!fresh` guard & `fresh.couponCode` | [x] Fixed |
| [BUG-017](#bug-017-paypreference-not-updated-when-reusing-an-existing-razorpay-order) | **Minor** | Payments / Realtime | Updates `payPreference: "online"` and emits `payment:onlineRequested` | [x] Fixed |
| [BUG-018](#bug-018-markpaid-leaves-table-status-stale-if-settlesession-returns-409) | **Minor** | Admin Sessions | Syncs `table.status` to `bill_requested` when `frozenNow && !result.claimed` | [x] Fixed |
| [BUG-019](#bug-019-orphaned-empty-active-session-if-crash-before-cleanup) | **Minor** | Sessions | Closes leftover empty sessions on re-scan; excludes stale empty sessions from `unpaid`/`openTables` | [x] Fixed |
| [BUG-020](#bug-020-inconsistent-order-queries-sessionorders-vs-ordersession) | **Minor** | Orders / Billing | All session-level reads standardized on `session.orders` | [x] Fixed |
| [BUG-021](#bug-021-concurrent-menu-image-update-cleanup-race) | **Minor** | Menu / Storage | Atomic pre-update capture (`new: false`) + `MenuItem.exists({ image: old.image })` guard | [x] Fixed |
| [BUG-022](#bug-022-couponvalidator-accepts-impossible-iso-datetime-strings) | **Minor** | Validation / Coupons | Rejects plain, `"T"` ISO, and space-separated impossible `YYYY-MM-DD` calendar dates | [x] Fixed |
| [BUG-023](#bug-023-loginlimiter-runs-before-protectadmin-on-change-password) | **Minor** | Auth / Rate Limiting | `protectAdmin` runs before separate `changePasswordLimiter` keyed by `req.admin._id` | [x] Fixed |
| [BUG-024](#bug-024-no-magic-byte-verification-on-image-uploads) | **Minor** | Security / Uploads | Checks JPEG/PNG/WebP/GIF magic bytes in `upload.js` | [x] Fixed |
| [BUG-025](#bug-025-changepassword-missing-null-admin-guard) | **Minor** | Auth | Guards `if (!admin) throw new ApiError(401, ...)` | [x] Fixed |
| [BUG-026](#bug-026-bcrypt-72-byte-truncation-and-seedadmin-max-length) | **Minor** | Auth / Validation | Enforces `Buffer.byteLength(..., "utf8") <= 72` in `authValidator.js` and `seedAdmin.js` | [x] Fixed |
| [BUG-027](#bug-027-duplicate-menuitemid-lines-bypass-max-20-per-order) | **Minor** | Validation / Orders | Sums qty per `menuItemId` and rejects total `> 20` | [x] Fixed |
| [BUG-028](#bug-028-no-pertablelimiter-on-bill-and-coupon-routes) | **Minor** | Rate Limiting | Added `sessionReadLimiter`, `orderReadLimiter`, `billLimiter`, and `couponLimiter` | [x] Fixed |
| [BUG-029](#bug-029-cloudinaryimage-regex-ignores-cloud-name-and-query-strings) | **Minor** | Storage | Validates escaped `env.cloudinaryCloudName` and allows optional `?query` | [x] Fixed |
| [BUG-030](#bug-030-payonlinemandatory-ignores-missing-razorpay-webhook-secret) | **Minor** | Settings / Payments | Blocks enabling `payOnlineMandatory` without `RAZORPAY_WEBHOOK_SECRET` | [x] Fixed |
| [BUG-031](#bug-031-env-parsing-edge-cases-and-weak-placeholder-blocklist) | **Minor** | Config | Throws on empty `CLIENT_URL` in prod; strict `parseTrustProxy`; wider placeholder check | [x] Fixed |
| [BUG-032](#bug-032-phone-validation-rejects-international-numbers) | **Minor** | Validation / Sessions | Accepts 10-digit Indian mobile numbers (`6-9`) only | [-] By Design |
| [BUG-033](#bug-033-unrestricted-billprefix-characters) | **Minor** | Validation / PDF | Enforces `/^[A-Za-z0-9_-]+$/` | [x] Fixed |
| [BUG-034](#bug-034-phone-only-session-rejoin-trade-off) | **Minor** | Auth / Sessions | Phone-only QR session rejoin for no-signup dining UX | [-] By Design |
| [BUG-035](#bug-035-verifyrazorpaypayment-null-session-dereference) | **Minor** | Payments | Guards `if (!session)` cleanly with `404` | [x] Fixed |
| [BUG-036](#bug-036-sync-pdf-render-errors-after-headers-sent) | **Minor** | PDF / Error Handling | Wraps `renderBillPdf()` + `doc.end()` in `try/catch` and calls `res.destroy(error)` | [x] Fixed |
| [BUG-037](#bug-037-pdf-layout-quirks-on-long-bills-and-long-names) | **Minor** | PDF | Reserves `60pt` per page; dynamic `qrY` & caption below wrapped restaurant name | [x] Fixed |
| [BUG-038](#bug-038-createcoupon-does-not-clear-maxdiscount-for-flat-coupons) | **Minor** | Coupons | Clears `maxDiscount: null` for `flat` coupons on create | [x] Fixed |
| [BUG-039](#bug-039-getorcreatepayment-32s-wait-window-is-short) | **Minor** | Payments | Raised wait window to `20 × 400ms` (~8s) | [x] Fixed |
| [BUG-040](#bug-040-gettopitems-nondeterministic-name-and-isveg) | **Minor** | Analytics | Sorts paid `orders` by `{ createdAt: -1 }` | [x] Fixed |
| [BUG-041](#bug-041-admin-list-endpoint-pagination-and-sort-gaps) | **Minor** | Admin APIs | Added `page`/`limit` + `pagination` metadata to `getSessions`, `getOrders`, `getPaymentsToReview`; validates `?status=` | [x] Fixed |
| [BUG-042](#bug-042-db-listeners-and-cloudinary-upload-timeout-missing) | **Minor** | Ops / Resilience | Added `error`/`disconnected`/`reconnected` listeners and Cloudinary `timeout: 60000` | [x] Fixed |
| [BUG-043](#bug-043-minor-schema-constraints-indexes-and-round2-extreme-edge) | **Minor** | DB / Utils | Added all missing indexes/constraints; `round2()` safe for `>= 1e15` | [x] Fixed |
| [BUG-044](#bug-044-counter-payment-record-silently-dropped-on-db-error) | **Minor** | Payments / Analytics | Emits `payment:alert` to admins on failure (full atomicity needs replica-set tx) | [~] Partial (Replica Set) |
| [BUG-045](#bug-045-zero-price-only-order-deadlock) | **Minor** | Billing / Payments | `freezeBill()` rejects `subtotal <= 0` so staff close complimentary tables | [x] Fixed |
| [BUG-046](#bug-046-missing-test-suite-and-legacy-multer-1x) | **Minor** | Testing / Dependencies | Added `npm test` suite (7/7 passing); `multer` `1.4.5-lts.2` upgrade & `npm audit` need online access | [~] Partial (Offline) |

---

## Status Notes on Remaining Partial / By-Design Items

### Replica-Set Transaction Trade-Off (`BUG-004`, `BUG-008`, `BUG-009`, `BUG-044`)
- `docker-compose.yml` runs standalone `mongo:7`, which does not support multi-document transactions.
- Each of these 4 paths now has strong single-document guards, rollbacks, unique indexes, and/or admin alerts so data stays consistent without breaking standalone MongoDB.
- If you move exclusively to MongoDB Atlas (or configure `mongo:7` as a single-node replica set), these can optionally be upgraded to multi-document transactions.

### By-Design Decisions (`BUG-032`, `BUG-034`)
- **BUG-032:** `backend/src/validators/sessionValidator.js` restricts phone numbers to 10-digit Indian mobile numbers (`[6-9]\d{9}`). Relax only if international guests need to order.
- **BUG-034:** Phone-only session rejoin keeps QR dining signup-free. Add a short table PIN if stricter guest isolation is required.

### Offline Dependency Upgrade (`BUG-046`)
- Automated unit and HTTP smoke tests are now in `backend/tests/backend.test.js` (`npm --prefix backend test`).
- When online, run `npm --prefix backend audit` and evaluate upgrading `multer` from `1.4.5-lts.2` to `2.x`.

---

## Already Fixed From Earlier Audit (2026-12-29)
- `Payment.razorpayPaymentId` / `razorpayOrderId` partial unique indexes and open `{ session, amount }` partial index.
- Razorpay webhook `order_id`, `currency`, `status`, `!session`, `11000`, and duplicate captured payment (`extra` review doc) handling.
- `verifyRazorpayPayment()` capture-status verification via `razorpay.payments.fetch()`.
- `razorpaySignature.js` strict 64-char hex check.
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
