# NIB-Connect

## Supplier Enterprise Suite Module

The supplier workspace supports company profiles, product and inventory management, order fulfillment views, printable waybills, settlement receipts and business metrics. The complete shared journey remains unverified in this checkout.

### Pages

| Page | Purpose |
| --- | --- |
| `/supplier/profile` | Company details and verification status |
| `/supplier/products` | Catalog, pricing, stock and activation |
| `/supplier/orders` and `/supplier/orders/:id` | Received orders and fulfillment actions |
| `/supplier/waybills/:orderId` | Printable shipment record |
| `/supplier/settlements` and `/supplier/settlements/:orderId` | Cleared-order records and receipts |
| `/supplier/dashboard` | Inventory alerts, order status and settlement metrics |

### APIs and business rules

The frontend uses `/api/supplier/profile`, `/api/supplier/products`, `/api/supplier/orders`, `/api/supplier/settlements` and `/api/supplier/dashboard`. Order actions use `POST /api/supplier/orders/:id/dispatch` and `POST /api/supplier/orders/:id/mark-arrived`. Waybills use `GET /api/supplier/orders/:id/waybill`. Public catalog requests use `/api/products` and `/api/products/:id`.

The intended role is `TIER1_SUPPLIER`. Only active products from verified suppliers belong in the beneficiary catalog. Fulfillment progresses from `PLACED` to `DISPATCHED_IN_TRANSIT`, then `DELIVERED_PENDING_HANDSHAKE`, then `VERIFIED_AND_CLEARED` after the shared beneficiary confirmation. The receipt view presents cleared orders. The waybill is intended to carry a backend-issued code and signature. Its security properties remain unverified.

Settlement receipts display the amount and reference supplied by the shared ledger. The supplier workspace does not replace the beneficiary confirmation or escrow-clearing service.

### Local checks and deployment

Install dependencies in `server/` and `client/` with `npm ci`. Configure the backend database and the frontend `VITE_API_BASE_URL` for the intended environment. Start the backend with `npm run dev` in `server/` and the frontend with `npm run dev` in `client/`. The client has a Vercel SPA rewrite in `client/vercel.json`. No deployed URLs were supplied or verified.

Run `npm run lint` and `npm run build` in `client/`. Run `node --test tests/supplier-*.test.js` and `npx prisma validate` in `server/`. Focused frontend tests can be run with `node --test tests/supplier-*.test.js` in `client/` where shell glob expansion is supported.

### Evidence and limitations

See [Week 6 acceptance](docs/student2-week6-acceptance.md), [manual cases](docs/student2-test-cases.md) and the [demo script](docs/student2-demo-script.md). The local UI preview uses sample data and is unsuitable as integration evidence. Final supplier screenshots and a recorded demo are outstanding. Use approved test accounts; no credentials are included.

### Individual contribution

Student 2, Melat Mehari, is responsible for the Supplier Enterprise Suite. The module covers supplier profile and catalog views, fulfillment and waybill presentation, settlement views, dashboard analytics, and supplier integration documentation. Week 6 changes include the cleared-order receipt link, editable dashboard date ranges, test cases and presentation notes. Shared beneficiary confirmation and clearing remain with their respective module owners.

## Supplier Enterprise Dashboard — Week 5

The supplier dashboard is available at `/supplier/dashboard`. It displays inventory metrics, stock alerts, operational orders and settlement analytics through `GET /api/supplier/dashboard`. See [Week 5 integration and verification notes](docs/supplier-week5.md) for the current limitations and acceptance checklist.

The Week 4 supplier settlement views, proposed API contract, verification results and outstanding integration work are documented in [Supplier Settlements](docs/supplier-week4.md).

Supplier Week 3 progress and outstanding dependencies are documented in [Supplier Order Fulfillment](docs/supplier-week3.md).

Supplier Week 2 implementation status and preview instructions are in [docs/supplier-week2-ui.md](docs/supplier-week2-ui.md).

## Beneficiary Gateway Module

The Beneficiary Gateway supports women startup owners through account access, startup profile management, allocated vouchers, verified supplier ordering, delivery confirmation, settlement receipts, notifications, and account-impact summaries. The UI follows the existing NIB-Connect botanical green design and adapts to desktop, tablet, and mobile screens.

### Pages

- `/register` and `/login` — startup-owner account creation, validation, login, and session-expiry feedback.
- `/dashboard` — voucher totals, order counts, pending OTP alert, financial impact, recent orders, quick actions, and latest cleared-order summary.
- `/startup/profile` and `/vouchers` — beneficiary profile and voucher management.
- `/products`, `/orders/new`, `/orders`, and `/orders/:id` — product catalog, validated order preview, order list, delivery OTP, and clearing receipt.
- `/notifications` and `/offline` — read/unread delivery and voucher alerts, and the offline fallback.

### APIs and business rules

The authenticated Axios client sends `Authorization: Bearer <token>` using `VITE_API_BASE_URL`. Auth routes implemented by the checked-in backend are `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/users/me`. Existing frontend profile/voucher adapters use `GET/POST/PATCH /api/startup/profile` and `GET /api/vouchers/me`; these beneficiary routes are not currently present in the checked-in server.

The assignment-defined frontend order contracts are `GET /api/orders` and `POST /api/orders/:id/confirm-delivery` with `{ "otp": "123456" }`. Notifications use `GET /api/notifications`, `PATCH /api/notifications/:id/read`, and `PATCH /api/notifications/read-all`. The server currently has no order, product, voucher, profile, OTP, or notification implementation, so no live settlement is claimed. Demo OTP codes only affect development sample data.

Orders require whole positive quantities, active in-stock products from verified Tier-1 suppliers, and an allocated unexpired voucher with sufficient balance in the matching currency. Confirming a delivered order changes it to `VERIFIED_AND_CLEARED` and the voucher to `REDEEMED_AND_SETTLED`. OTP values remain in component memory and are cleared after success. HTTP 401 clears the access token and returns the user to Login with the intended route preserved.

### Local setup and checks

From `client/`, install dependencies and set `VITE_API_BASE_URL` to the backend API root (for example `http://localhost:5000/api`). Run `npm run dev` for local development. To install/test the PWA, run `npm run build` and `npm run preview`, visit once online, then disable network to see the cached offline fallback. For an explicit local authentication preview, set `VITE_USE_MOCK_AUTH=true`; do not use that mode as a live-service demonstration.

Focused checks: `npm run lint`, `npm run build`, `npm run test:week2`, and `npm run test:week3`. Browser suites require an already-running frontend and the configured Playwright module. Manual end-to-end checks are listed in [docs/student1-test-cases.md](docs/student1-test-cases.md); the 4-minute presentation flow is in [docs/student1-demo-script.md](docs/student1-demo-script.md).

### Screenshots and demo material

Existing frontend evidence: [Week 2 profile/voucher screenshots](docs/week2/README.md) and [Week 3 ordering screenshots](docs/week3/audit-2026-11-16/). New Week 6 screenshots, a demo recording, and a live presentation have not been produced in this workspace.

### Known limitations and deployment

The backend currently provides only authentication and user lookup. Profile, voucher, product, order placement, order listing, OTP confirmation, and notification endpoints must be implemented/deployed and their response schemas confirmed before the complete journey can be demonstrated against live data. The frontend has Vercel SPA rewrite configuration in `client/vercel.json`; deploy with the project root set to `client` and `VITE_API_BASE_URL` set to the deployed backend API root. No hosting account, production backend URL, or deployment credentials were supplied, so the frontend has not been deployed and no live URL is available. Demo credentials are not committed; use a team-approved test account or the explicitly enabled local mock-auth mode.

### Individual contribution

Student 1: beneficiary-facing React routes, profile/voucher/order UI, delivery handshake and receipt presentation, dashboard and PWA shell, token-expiry handling, frontend integration adapters, tests, and module documentation. Server routes and business logic remain the responsibility of the backend team.
