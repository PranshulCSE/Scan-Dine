# ScanDine

QR based menu, ordering and billing system for a single restaurant.
Guests scan the QR on their table, order from their phone, and pay **after** the meal
(online with Razorpay or at the counter). The restaurant gets live orders, coupons,
GST billing, e-bills (PDF) and sales reports.

> Status: **backend and frontend complete** (customer flow + full admin panel). Not yet tested against a real MongoDB / Razorpay account, see "Known limitations".

## Features

**Customer (no app, no signup)**
- Scan the table QR, enter name + phone, and join the table session.
- Family/friends can join the same table from their own phones.
- Browse the menu (veg / non-veg, bestsellers, sold-out items greyed out).
- Place multiple orders in one visit and track each order live.
- Request the bill, cancel the request if they want to order more.
- Apply a coupon, pay online (Razorpay) or choose pay at counter.
- Download the e-bill as a PDF (only after payment).

**Restaurant admin**
- Roles: owner, staff, kitchen. JWT login.
- Live orders with status changes (Socket.io), alerts for bill requests.
- Menu and category management, image upload (Cloudinary), availability toggle.
- Tables with printable QR codes (single PNG, PDF sheet, regenerate if leaked).
- Coupons (percent / flat, minimum order, cap, expiry, usage limits).
- Settings: restaurant name, GSTIN, GST on/off and %, "online pay mandatory".
- Unpaid tables list, "walkout" tracking, manual close, mark paid at counter.
- Payments that need manual review (money received but could not be applied).
- Analytics: sales summary and top items (owner only).

## Tech stack

Node.js (ESM), Express 4, MongoDB + Mongoose 8, Socket.io, Zod, JWT, bcryptjs,
Razorpay SDK, PDFKit, qrcode, Cloudinary, Helmet, CORS, rate limiting.
Frontend: React 18, Vite 5, Tailwind CSS 3, shadcn/ui, TanStack Query, react-router, socket.io-client.

## How a table session works

1. Customer scans the QR (`/t/<qrToken>`) and joins with name + phone. The table gets
   an **active** session; everyone at that table shares it.
2. They place orders any time. The kitchen sees them live.
3. **Request bill** freezes the bill (status `bill_requested`). Cancelling the request
   unfreezes it so more orders can be added.
4. They pay: online (Razorpay) or "pay at counter", which the admin confirms.
5. Session becomes **paid**, the table becomes **free**, the e-bill unlocks.
6. If someone leaves without paying, the admin closes the session and it appears in
   the "walkout" list with the unpaid amount.

## Quick start (local)

Requirements: Node 18.11+ and MongoDB (local or Atlas).

```bash
cd backend
cp .env.example .env        # then edit MONGO_URI and JWT_SECRET
npm install
npm run seed:admin          # creates the owner login + default settings
npm run seed:demo           # optional: sample menu, 8 tables, 2 coupons
npm run dev                 # http://localhost:5000/api/health
```

`seed:demo` prints each table's QR link. Both seed scripts are safe to run again.

Frontend (in a second terminal):

```bash
cd frontend
npm install
npm run dev                 # http://localhost:5173 (proxies /api to the backend)
```

## Quick start (Docker)

```bash
cp backend/.env.example backend/.env    # edit the secrets
docker compose up --build
# in another terminal:
docker compose exec backend npm run seed:admin
docker compose exec backend npm run seed:demo
```

MongoDB data is kept in the `mongo-data` volume.

## Environment variables (`backend/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Signs admin tokens (customer tokens use a derived secret). Min 32 characters in production |
| `PORT` | no | Default 5000 |
| `NODE_ENV` | no | `development` or `production` |
| `JWT_EXPIRES_IN` | no | Admin token lifetime, default 7d |
| `CLIENT_URL` | no | Frontend URL(s), comma separated: CORS origins. The first one is the base of QR links |
| `TRUST_PROXY` | no | Number of reverse proxies in front (nginx = 1) |
| `CLOUDINARY_*` | no | Image upload (3 keys). Disabled if empty |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | no | Online payments. Only counter payment works if empty |
| `RAZORPAY_WEBHOOK_SECRET` | no | Verifies Razorpay webhooks |
| `SEED_ADMIN_*` | password required | Name, email, password for `seed:admin` (no default password) |

### Razorpay dashboard setup

1. Use **Test mode** keys while developing.
2. Settings, Webhooks, add `https://<your-server>/api/webhooks/razorpay`.
3. Event: `payment.captured`. Secret: same as `RAZORPAY_WEBHOOK_SECRET`.
4. Keep payment capture on **automatic**.

## API overview

All responses look like `{ success, message, data }`. Admin routes need
`Authorization: Bearer <admin token>`; customer routes need the session token
returned by `POST /api/sessions/start`.

### Public

| Method | Route | What it does |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/menu` | Active categories with their items |
| GET | `/api/settings/public` | Restaurant name, GST info, payment options |
| GET | `/api/tables/:qrToken` | Resolve a QR token to a table |

### Customer (session token)

| Method | Route | What it does |
|---|---|---|
| POST | `/api/sessions/start` | Join a table (name, phone, qrToken); returns token |
| GET | `/api/sessions/me` | Current session with orders |
| POST | `/api/orders` | Place an order (prices always come from the database) |
| GET | `/api/orders/:id` | Track one order |
| GET | `/api/sessions/me/bill` | Current bill (subtotal, discount, GST, total) |
| GET | `/api/sessions/me/bill/pdf` | Download e-bill (only when paid) |
| POST / DELETE | `/api/sessions/me/coupon` | Apply / remove a coupon |
| POST | `/api/sessions/me/request-bill` | Freeze the bill |
| POST | `/api/sessions/me/cancel-bill` | Unfreeze to order more |
| POST | `/api/sessions/me/pay-at-counter` | Tell the staff you will pay at the counter |
| POST | `/api/payments/razorpay/create` | Create a Razorpay order for the bill |
| POST | `/api/payments/razorpay/verify` | Verify the checkout signature and settle |
| POST | `/api/webhooks/razorpay` | Razorpay server-to-server confirmation |

### Admin (`/api/admin/...`)

| Area | Routes |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me` |
| Categories | `GET`, `POST`, `PUT /:id`, `DELETE /:id` on `/categories` |
| Menu items | `GET`, `POST`, `PUT /:id`, `PATCH /:id/availability`, `DELETE /:id` on `/menu-items` |
| Upload | `POST /upload` |
| Tables | `GET`, `POST`, `DELETE /:id`, `GET /:id/qr` (`?format=png`), `GET /qr/download-all`, `POST /:id/regenerate-qr` on `/tables` |
| Orders | `GET /orders`, `PATCH /orders/:id/status` |
| Coupons | `GET`, `POST`, `PUT /:id`, `PATCH /:id/toggle` on `/coupons` |
| Settings | `GET`, `PUT` on `/settings` |
| Sessions | `GET /sessions?status=unpaid\|active\|bill_requested\|paid\|walkout`, `GET /sessions/:id`, `GET /sessions/:id/bill/pdf`, `POST /sessions/:id/mark-paid`, `POST /sessions/:id/close` |
| Payments | `GET /payments/review`, `PATCH /payments/:id/resolve` |
| Analytics (owner) | `GET /analytics/summary`, `GET /analytics/top-items` |

## Real-time events (Socket.io)

Connect with `auth: { type: "admin" | "customer", token }`. Admins join room `admins`,
customers join `session:<id>`.

`order:new`, `order:statusChanged`, `bill:requested`, `bill:cancelled`, `bill:updated`,
`table:statusChanged`, `session:statusChanged`, `session:paid`,
`payment:counterRequested`, `payment:needsReview`.

## Safety design (good interview talking points)

- **Server-side money maths.** The client never sends prices or totals; the server
  rebuilds subtotal, coupon and GST from the database and snapshots item prices on each order.
- **Frozen bills.** Requesting the bill stores a snapshot including the GST settings at
  that moment, so later settings changes do not alter it.
- **Atomic operations.** Session creation, payment settlement, bill freezing and order
  de-duplication use atomic MongoDB updates / unique indexes to stay correct under
  double-taps and concurrent requests.
- **Razorpay verification.** Checkout signature and webhook signature use HMAC with
  timing-safe comparison; the webhook is verified on the raw body; confirming a payment
  is idempotent (checkout + webhook racing is safe).
- **Money that cannot be applied** (e.g. paid after the session was closed) is flagged
  `needsReview` and shown to the admin instead of being lost.
- **QR tokens are random**, not table numbers, and can be regenerated.
- **Separate JWT secrets** for admins and customers, so tokens are not interchangeable.
- Coupons are consumed only when payment succeeds; per-user limits use the phone number.
- Helmet, CORS allow-list, rate limiting, Zod validation on every input.

## Project structure

```
scandine/
  docker-compose.yml
  backend/
    Dockerfile
    src/
      app.js            Express app (middleware + routes)
      server.js         HTTP + Socket.io server, graceful shutdown
      config/           env, database, cloudinary, razorpay
      models/           Mongoose schemas
      controllers/      Request handlers
      routes/           URL to controller mapping
      validators/       Zod schemas
      middleware/       auth, validation, upload, error handler
      socket/           Socket.io setup and emit helpers
      utils/            billing, payment, PDF, QR, dates...
      scripts/          seedAdmin.js, seedDemo.js
```

## Roadmap

- [x] Backend API (all features above)
- [ ] Customer web app (menu, cart, table tracking, bill, e-bill)
- [ ] Admin dashboard (live orders, menu, tables and QR, coupons, reports)
- [ ] Optional prepaid mode (kitchen gets the order only after payment)
- [ ] Hindi item names in the PDF bill (embed a Noto font)

## Known limitations

- A single-use coupon applied on two tables at the same time can be used twice.
- Bill PDFs print the current restaurant name and GSTIN, not a historical copy.

## Admin panel screens

| Screen | Path | Roles |
|---|---|---|
| Live orders | `/admin` | owner, staff, kitchen |
| Tables and bills | `/admin/tables` | owner, staff |
| QR codes | `/admin/qr` | owner, staff (add/delete/regenerate: owner) |
| Menu items | `/admin/menu` | owner, staff |
| Categories | `/admin/categories` | owner, staff |
| Coupons | `/admin/coupons` | view: owner, staff. Change: owner |
| Payment issues | `/admin/payments` | owner, staff |
| Reports | `/admin/reports` | owner |
| Settings | `/admin/settings` | view: owner, staff. Change: owner |

Customer screens: `/t/<token>` (join), `/menu`, `/cart`, `/my-table`, `/bill`.

## Known limitations

- A coupon whose last use is taken by another table after a bill was frozen still gives its discount to that bill. The counter is not pushed above the limit and the admins get a `coupon:limitExceeded` event.
- Bill PDFs print the current restaurant name and GSTIN, not the values at the time of the bill.
- The PDF uses "Rs." and has no Hindi font.
- QR links point to `localhost` unless `CLIENT_URL` is set in `backend/.env`.
- The new-order sound needs one click on the page first (browser rule).
- Coupons cannot be deleted, only disabled (old bills refer to them).
- Refunds are done by hand in the Razorpay dashboard; the "Payment issues" screen only keeps the record.

## Roadmap ideas

- Prepaid mode: the kitchen gets an order only after payment.
- Alert badge for payment issues on the live orders screen.
- Image link option for dishes (upload is the only way now).
- Automated tests (backend with a real test database, frontend end-to-end).
- Deploy guide (Render / VPS + MongoDB Atlas).
