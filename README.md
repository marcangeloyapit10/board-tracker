# BoardTrack PSU — Boarding House Finder & Rent Tracker

A full-stack Node.js (ES Modules) web application for Pangasinan State University (PSU) students and boarding house landlords to discover verified campus housing on an interactive map, manage room bookings, track monthly rent with automatic late penalties, and collect rent payments online in test/sandbox mode.

- **Case Study:** ELEC3 CS-10 — Boarding House Finder and Rent Tracker
- **Live URL:** `<add-your-deployed-render-or-railway-url-here>`
- **Architecture Page:** `/architecture` ([docs/architecture.html](docs/architecture.html))
- **AI Slop Comparison Page:** `/compare` ([public/compare.html](public/compare.html))

---

## 1. Problem Statement, Objectives, and Intended Users

### Problem Statement
Students across Pangasinan State University campuses (Lingayen, Urdaneta, Bayambang, San Carlos, and Alaminos) rely on word-of-mouth or scattered social media posts to find boarding houses, often without accurate walking distances or room availability. Landlords still track monthly rent, utility fees, late penalties, and paper receipts manually in notebooks.

### Objectives
1. Provide a searchable, map-backed directory of boarding houses near PSU campuses with live OSRM walking/tricycle commute estimates.
2. Digitize room booking requests, occupancy tracking, monthly rent billing, and 2% per 30-day overdue penalty calculations.
3. Offer downloadable CSV rent ledgers and HMAC-verified online test-mode rent payments alongside manual cash/GCash Official Receipts (`OR-YYYYMMDD-XXXXXX`).

### Intended Users
- **Tenants (PSU Students / Boarders):** Search houses, inspect campus commute distances, apply for rooms, track bills, pay rent online (test mode), and export payment ledgers.
- **Landlords (Property Owners / Caretakers):** List boarding houses and rooms, auto-locate properties with Nominatim, approve/activate tenant bookings, issue monthly bills, and record cash/GCash receipts.

---

## 2. Features

- **Boarding House Finder & Interactive Map:** Filter by PSU campus, gender policy (`Co-ed`, `Ladies Only`, `Gentlemen Only`), room type (`Bedspace`, `Solo`, `Twin`, `Quad`), maximum monthly rent, and keyword search, rendered on a Leaflet + OpenStreetMap map.
- **Live Geocoding & Route Distance:** Server-side Nominatim address search (`GET /api/geo/search`) and OSRM walking/tricycle commute calculation (`GET /api/geo/distance`) with Haversine fallback and 30-minute caching.
- **Role-Based Booking Workflow:** Tenants submit booking requests (`pending`); landlords approve and activate tenancies (`active`), automatically updating `occupied_beds` and issuing the first monthly rent bill.
- **Rent Tracker & Late Penalty Engine:** Dynamically computes 2% late penalty per 30 days past due date (`calculateLatePenalty`), aggregates totals (`summarizeBillsByStatus`), and exports RFC-4180 CSV ledgers (`GET /api/bills/export/csv`).
- **Online Test Payment & Official Receipts:** Supports Xendit Test Mode, Stripe Test Mode, and a built-in HMAC-verified Sandbox Checkout (`/sandbox-checkout.html`), confirming bills only after webhook signature verification.

> **Presentation Tip:** Add screenshots of the Finder map, Tenant Rent Tracker, Landlord Portal, Checkout flow, and API responses in `docs/screenshots/` and link them here before presentation day.

---

## 3. Tech Stack

| Layer | Technology |
| --- | --- |
| **Runtime & Language** | Node.js `>=22.0.0` (verified on v24.9.0), JavaScript ES Modules (`"type": "module"`) |
| **Web Framework** | Express `^4.21.2` |
| **Database** | SQLite via `sql.js` `^1.12.0` (persisted to `data/boardtrack.sqlite`, auto-seeded if empty) |
| **Security & Middleware** | `helmet` `^8.0.0`, `cors` `^2.8.5`, Node `crypto` (`scryptSync` + HMAC-SHA256 JWT) |
| **Frontend** | Semantic HTML5, CSS3 Grid/Flexbox, Vanilla ES Module JS, Leaflet `1.9.4` + OpenStreetMap |
| **External APIs** | OpenStreetMap Nominatim (geocoding), OSRM (routing), Xendit/Stripe Test Mode |
| **Testing** | Node.js built-in test runner (`node:test`, `node:assert/strict`, `mock`) |
| **Hosting** | Render / Railway / Koyeb free tier (`npm start`) |

---

## 4. System Architecture

View the interactive light/dark-mode architecture diagram at `/architecture` or open [docs/architecture.html](docs/architecture.html).

```text
[Tenants & Landlords]
        │  HTTPS · JSON · JWT Bearer
        ▼
[Express App (src/app.js)] ──► helmet, cors, requestLogger, authenticate, requireRole, errorHandler
        │
        ├──► Routes & Controllers (auth, houses/rooms, bookings, bills, payments, geo)
        │
        ├──► Services (rentCalculator, geoService, paymentService, exportService)
        │
        ├──► SQLite via sql.js (users, boarding_houses, rooms, bookings, rent_bills, payments)
        │
        └──► Server-Side fetch() (5s timeout) ──► Nominatim · OSRM · Xendit/Stripe Test Webhook
```

---

## 5. Course Topics Map (ELEC3 Syllabus)

| Syllabus Topic | File | Function / Symbol |
| --- | --- | --- |
| **JS Fundamentals** (variables, constants, types, operators, conditionals, loops, arrays, objects) | `src/services/rentCalculator.js` | `LATE_PENALTY_RATE_PER_30_DAYS`, `calculateLatePenalty`, `summarizeBillsByStatus` |
| **Functions & Methods** (parameters, return values, arrow functions, `filter`, `map`, `Object.entries`) | `src/controllers/houseController.js`, `src/services/rentCalculator.js` | `listHouses`, `formatHouseRow`, `summarizeBillsByStatus` |
| **Callback Functions** (array callbacks + Node.js callback API + `EventEmitter`) | `src/utils/auditLogger.js` | `auditEvents.on('audit', ...)`, `fs.appendFile(..., cb)`, `fs.readFile(..., cb)` |
| **Sync vs. Async / Blocking vs. Non-blocking** | `src/services/rentCalculator.js`, `src/services/geoService.js` | Sync `calculateLatePenalty()` vs. async `geocodeAddress()` / `exportBillsToCsv()` |
| **Promises** (`.then().catch().finally()` chain AND `async/await`) | `src/services/geoService.js` | `getRouteToCampus()` (`.then().catch().finally()`) and `geocodeAddress()` (`async/await`) |
| **Error Handling** (`throw`, `try...catch...finally`, async errors, error middleware) | `src/utils/errors.js`, `src/middleware/errorHandler.js`, `src/db/database.js` | `AppError`, `asyncHandler`, `errorHandler`, `runInTransaction` |
| **ES Modules** (`import`/`export` across routes, controllers, services, middleware, utils) | `src/app.js` and all `src/**/*.js` | `"type": "module"` in `package.json` |
| **npm & `package.json`** (`dependencies`, `scripts`, `prestart`) | `package.json` | `prestart`, `start`, `dev`, `test`, `seed` |
| **Built-in Modules** (`fs`, `path`, `crypto`, `events`, `url`) | `src/utils/cryptoHelper.js`, `src/utils/auditLogger.js`, `src/services/exportService.js` | `hashPassword`, `signToken`, `generateReceiptNumber`, `exportBillsToCsv` |
| **Web Server, HTTP Methods & REST API** (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, JSON) | `src/routes/*.js`, `src/controllers/*.js` | All `/api/*` endpoints |
| **Middleware** (built-in, custom, third-party, error-handling) | `src/app.js`, `src/middleware/*.js` | `express.json()`, `requestLogger`, `authenticate`, `requireRole`, `cors`, `helmet`, `errorHandler` |
| **Git & GitHub** | Repository root | Feature branches, PRs, `.gitignore` |

---

## 6. RESTful API Endpoints

All errors return a consistent JSON shape: `{ "error": "Descriptive message" }`.

| Method | Path | Description | Request Body | Sample Response | Role |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Service health check | — | `{"status":"ok"}` | Public |
| `POST` | `/api/auth/register` | Create tenant or landlord account | `{full_name, email, password, role, phone, campus}` | `201 {"user":{...},"token":"..."}` | Public |
| `POST` | `/api/auth/login` | Authenticate and receive JWT | `{email, password}` | `200 {"user":{...},"token":"..."}` | Public |
| `GET` | `/api/auth/me` | Get current authenticated profile | — | `200 {"user":{...}}` | Authenticated |
| `GET` | `/api/houses` | List & filter boarding houses + rooms | Query: `campus, policy, roomType, maxRent, search` | `200 {"houses":[...],"campuses":{...}}` | Public |
| `GET` | `/api/houses/mine` | List houses owned by signed-in landlord | — | `200 {"houses":[...]}` | Landlord |
| `GET` | `/api/houses/:id` | Get single house & room inventory | — | `200 {"house":{...}}` | Public |
| `POST` | `/api/houses` | Create new boarding house (computes route) | `{name, address, barangay, city, nearest_campus, lat, lng, gender_policy, curfew, amenities}` | `201 {"house":{...},"route":{...}}` | Landlord |
| `PUT` | `/api/houses/:id` | Update owned boarding house | Partial house fields | `200 {"house":{...}}` | Landlord (Owner) |
| `DELETE` | `/api/houses/:id` | Delete owned boarding house | — | `204 No Content` | Landlord (Owner) |
| `POST` | `/api/houses/:houseId/rooms` | Add room to owned house | `{room_number, room_type, monthly_rent, utilities_fee, capacity}` | `201 {"room":{...}}` | Landlord (Owner) |
| `PUT` | `/api/rooms/:id` | Update owned room details | `{monthly_rent, utilities_fee, capacity, status}` | `200 {"room":{...}}` | Landlord (Owner) |
| `DELETE` | `/api/rooms/:id` | Delete owned room | — | `204 No Content` | Landlord (Owner) |
| `GET` | `/api/bookings` | View tenant or landlord bookings | — | `200 {"bookings":[...]}` | Authenticated |
| `POST` | `/api/bookings` | Request a room booking | `{room_id, move_in_date, notes}` | `201 {"booking":{...}}` | Tenant |
| `PATCH` | `/api/bookings/:id/status` | Approve, activate, end, or reject booking | `{status}` | `200 {"booking":{...}}` | Landlord (Owner) |
| `GET` | `/api/bills` | View rent bills + late penalties + summary | — | `200 {"bills":[...],"summary":{...}}` | Authenticated |
| `POST` | `/api/bills` | Issue monthly rent bill for active booking | `{booking_id, billing_month, due_date}` | `201 {"bill":{...}}` | Landlord (Owner) |
| `PUT` | `/api/bills/:id` | Edit unpaid bill | `{base_rent, utilities_fee, due_date}` | `200 {"bill":{...}}` | Landlord (Owner) |
| `DELETE` | `/api/bills/:id` | Delete bill with 0 paid amount | — | `204 No Content` | Landlord (Owner) |
| `GET` | `/api/bills/export/csv` | Export visible rent ledger as CSV | — | `200 text/csv` | Authenticated |
| `GET` | `/api/payments/online/status` | Check active test payment gateway mode | — | `200 {"enabled":true,"mode":"sandbox-simulator"}` | Public |
| `GET` | `/api/payments` | List payment history & Official Receipts | — | `200 {"payments":[...]}` | Authenticated |
| `POST` | `/api/payments/checkout` | Start online test payment for bill | `{bill_id}` | `201 {"checkoutUrl":"...","externalId":"..."}` | Tenant |
| `POST` | `/api/payments/cash` | Record manual cash/GCash payment | `{bill_id, amount, method}` | `201 {"payment":{...}}` | Landlord (Owner) |
| `POST` | `/api/payments/webhook` | Signed webhook confirming online payment | `{external_id, status, channel}` + HMAC header | `200 {"status":"paid","receiptNo":"OR-..."}` | Gateway Webhook |
| `GET` | `/api/geo/search?q=...` | Proxy Nominatim address search (cached) | Query: `q` | `200 {"results":[...]}` | Public |
| `GET` | `/api/geo/distance` | Proxy OSRM route distance to PSU campus | Query: `lat, lng, campus` | `200 {"route":{...}}` | Public |
| `GET` | `/api/system/audit` | Database table counts & recent audit logs | — | `200 {"counts":{...},"recentAuditLogs":[...]}` | Public |

---

## 7. External APIs & Payment Integration

| Service | Documentation Link | Purpose | Key Required? |
| --- | --- | --- | --- |
| **OpenStreetMap Nominatim** | https://nominatim.org/release-docs/latest/api/Search/ | Geocodes Pangasinan street addresses into coordinates (1 req/sec rate limit, custom `User-Agent`, 30m cache, 5s timeout). | No |
| **OSRM Routing API** | https://project-osrm.org/docs/v1/api/ | Computes walking/tricycle route distance & travel minutes to PSU campuses (cached 30m, 5s timeout, Haversine fallback). | No |
| **Leaflet + OpenStreetMap Tiles** | https://leafletjs.com/ | Interactive campus and boarding house map in `public/index.html`. | No |
| **Xendit / Stripe Test Mode + Sandbox Simulator** | https://developers.xendit.co/ / https://stripe.com/docs/api | Online rent checkout in test/sandbox mode. Amount is always read from SQLite and bills are only marked paid after HMAC/callback-token verification. | Optional (`XENDIT_SECRET_KEY` / `STRIPE_SECRET_KEY` in `.env`; defaults to built-in Sandbox Simulator) |

---

## 8. Installation and Local Run

Prerequisites: **Node.js 22 LTS or newer** (tested on Node `v24.9.0`).

```bash
# 1. Clone the repository and enter the folder
cd boardtrack-psu

# 2. Copy environment template
cp .env.example .env

# 3. Install dependencies and start the server (prestart runs npm install automatically)
npm start

# Or run in development mode with built-in Node file watching
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## 9. Environment Variables

Matches [.env.example](.env.example). Never commit `.env`.

| Variable | Description | Example / Default |
| --- | --- | --- |
| `PORT` | HTTP server port | `3000` |
| `NODE_ENV` | Runtime environment (`development`, `production`, `test`) | `development` |
| `JWT_SECRET` | Secret key for signing HMAC-SHA256 session tokens | Random 64-char string |
| `PAYMENT_WEBHOOK_SECRET` | Secret for verifying sandbox payment webhooks | Random secret string |
| `DB_PATH` | SQLite database file path | `./data/boardtrack.sqlite` |
| `NOMINATIM_USER_AGENT` | Required User-Agent for OpenStreetMap Nominatim policy | `BoardTrackPSU/1.0 (...)` |
| `OSRM_BASE_URL` | OSRM routing server base URL | `https://router.project-osrm.org` |
| `XENDIT_SECRET_KEY` | Optional Xendit test secret key (`xnd_development_...`) | *(blank = Sandbox Simulator)* |
| `XENDIT_CALLBACK_TOKEN` | Optional Xendit webhook verification token | *(blank)* |
| `STRIPE_SECRET_KEY` | Optional Stripe test secret key (`sk_test_...`) | *(blank)* |
| `STRIPE_WEBHOOK_SECRET` | Optional Stripe webhook signing secret | *(blank)* |

---

## 10. Database Setup and Sample Data

Run the standalone seed script anytime to reset and populate sample data:

```bash
npm run seed
```

> On free hosting platforms with ephemeral disks, `src/server.js` also automatically runs `seedDatabase({ force: false })` on startup when `users` is empty.

### Entity Relationship Overview
`users (landlord)` 1──* `boarding_houses` 1──* `rooms` 1──* `bookings` *──1 `users (tenant)`  
`bookings` 1──* `rent_bills` 1──* `payments`

### Sample Data Counts (Verified via `npm run seed`)

| Category / Table | Minimum Required | Seeded Count |
| --- | --- | --- |
| Role: `tenant` (`users`) | 20 | **22** |
| Role: `landlord` (`users`) | 20 | **20** |
| `boarding_houses` | 20 | **22** |
| `rooms` | 20 | **44** |
| `bookings` | 20 | **25** |
| `rent_bills` | 20 | **45** |
| `payments` | 20 | **25** |

### Demo Accounts for Presentation Testing (Test Passwords Hashed with `scrypt`)

| Role | Email | Password |
| --- | --- | --- |
| **Tenant (Student)** | `tenant.demo@psu-student.test` | `StudentPass123!` |
| **Landlord (Owner)** | `landlord.demo@psu-landlord.test` | `LandlordPass123!` |

*(All other seeded tenant/landlord accounts use the same corresponding demo password and fictional `@psu-student.test` / `@psu-landlord.test` addresses.)*

---

## 11. Testing

Run the automated test suite using Node's built-in test runner:

```bash
npm test
```

### Coverage Summary
- **16 tests across 4 suites** (`test/rentCalculator.test.js`, `test/geoService.test.js`, `test/api.test.js`):
  - Business logic positive, negative, and boundary cases (`calculateLatePenalty`, `calculateRentSummary`, `summarizeBillsByStatus`, `computeHaversineKm`, `hashPassword`, `verifyToken`).
  - Async Promise resolution & rejection (`geocodeAddress`, `getRouteToCampus`, `exportBillsToCsv`).
  - Mocked external API calls (`mock.method(globalThis, 'fetch', ...)` — zero internet required).
  - Live HTTP REST API integration tests on an ephemeral port (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, and signed payment webhook verification).
- Latest captured run output is saved in [docs/test-results.txt](docs/test-results.txt).

---

## 12. Deployment

Included [render.yaml](render.yaml) supports one-click deployment on **Render** (or **Railway** / **Koyeb**):
1. Push repository to GitHub (confirm `.env` and `data/*.sqlite` are excluded by `.gitignore`).
2. Create a Web Service connected to the repo with **Build Command:** `npm install` and **Start Command:** `npm start`.
3. Add environment variables from `.env.example` (`JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `NOMINATIM_USER_AGENT`, etc.).
4. **Free-tier notes:** Render free web services sleep after 15 minutes of inactivity (~30–60s cold start) and use an ephemeral filesystem; `server.js` automatically re-seeds the 42 users and 22+ records if the SQLite file is recreated on restart.

---

## 13. AI Slop vs. Properly Engineered Comparison

Open `/compare` inside the app (or [public/compare.html](public/compare.html)). Run `npm run test:slop` to verify that the unreviewed `ai-slop/rent-slop.js` fails 3/3 business-logic assertions (saved in [docs/slop-test-results.txt](docs/slop-test-results.txt)).

| Dimension | AI Slop (`ai-slop/`) | Engineered (`src/` & `public/`) |
| --- | --- | --- |
| **Code Structure** | Single unmodularized HTML + helper script | Clean ES Module layers (`routes`, `controllers`, `services`, `middleware`, `db`, `utils`) |
| **Readability** | Magic numbers & copy-pasted HTML | Named constants, JSDoc, reusable template helpers |
| **Validation** | Accepts negative rent & bad dates (`NaN`) | Strict input validation returning HTTP `400` |
| **Error Handling** | No try/catch, no API timeout | `AppError`, `asyncHandler`, centralized JSON error handler, 5s timeouts |
| **Security** | Hardcoded secret key, no auth | `.env` secrets, `scrypt` hashing, JWT RBAC, `helmet`, HMAC webhooks |
| **Accessibility** | Low contrast purple-on-navy | High-contrast palette, `aria-live` alerts, focus rings |
| **Responsiveness** | Fixed `1200px` layout breaks phones | Responsive CSS Grid & mobile breakpoints |
| **Performance** | Uncached lookups | 30-min TTL Nominatim/OSRM cache + SQLite transactions |
| **Tests** | No tests (fails `npm run test:slop`) | 16/16 passing `node:test` tests |
| **Documentation** | None | 16-section README + `/architecture` + `/compare` |

---

## 14. AI Usage Disclosure

- **Tools used:** Antigravity AI Coding Assistant (architecture planning, Express ES Module scaffolding, SQLite schema/seed generation, Leaflet/OSRM integration, `node:test` test suite, and documentation).
- **Human verification:** All generated business logic, security boundaries (JWT verification, ownership checks, webhook HMAC verification), UI responsiveness, and automated tests were reviewed and executed locally.

---

## 15. Contributors

| Name | GitHub Username | Role |
| --- | --- | --- |
| *Member 1* | `@username1` | Backend API, SQLite Schema & Seed, Auth/RBAC |
| *Member 2* | `@username2` | External APIs (Nominatim/OSRM), Payment Webhooks, Unit Tests |
| *Member 3* | `@username3` | Frontend UI/UX, Leaflet Map, Architecture & Compare Pages, Docs |
