# NIB-Connect

NIB-Connect is a B2B supply-chain platform. This repository contains the Week 1
authentication foundation, Week 2 RBAC and audit services, and the Week 3 NIB
operations monitoring layer.

## API setup

Requirements: Node.js 20 or newer and MySQL 8 or compatible.

1. In `server/`, run `npm ci`.
2. Copy `server/.env.example` to `server/.env` and set the database URLs and a
   random `JWT_SECRET` of at least 32 characters.
3. Generate the Prisma client and apply the checked-in migrations:

   ```sh
   npm run db:generate
   npx prisma migrate deploy
   ```

4. Start the API with `npm start`. Run API tests with `npm test`.

Public registration only accepts `WOMEN_STARTUP_OWNER` and `TIER1_SUPPLIER`.
Privileged operator and EU accounts must be provisioned through a controlled
process, not the public registration endpoint.

## Week 2 endpoints

All protected routes require `Authorization: Bearer <token>`.

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/api/audit-logs` | NIB system operator |
| `GET` | `/api/audit-logs/:id` | NIB system operator |
| `GET` | `/api/security-events` | NIB system operator |
| `POST` | `/api/vouchers` | NIB system operator |
| `GET` | `/api/vouchers` | NIB system operator |
| `GET` | `/api/vouchers/mine` | Startup owner; only their vouchers |
| `GET` | `/api/vouchers/summary` | EU compliance officer; aggregates only |
| `GET` | `/api/ops/dashboard` | NIB system operator |
| `GET` | `/api/ops/suppliers` | NIB system operator |
| `GET` | `/api/ops/suppliers/:id` | NIB system operator |
| `PATCH` | `/api/ops/suppliers/:id/verify` | NIB system operator; audit logged |
| `PATCH` | `/api/ops/suppliers/:id/unverify` | NIB system operator; audit logged |
| `GET` | `/api/ops/vouchers` | NIB system operator; filtered and paginated |
| `GET` | `/api/ops/vouchers/:id` | NIB system operator |
| `GET` | `/api/ops/orders` | NIB system operator; filtered and paginated |
| `GET` | `/api/ops/orders/:id` | NIB system operator; safe timeline and escrow details |
| `GET` | `/api/ops/escrow-summary` | NIB system operator; read-only |
| `GET` | `/api/products` | Startup owner; active products from verified suppliers only |

Audit logs accept `action`, `entityType`, `from`, `to`, `page`, and `limit`.
Security events accept `eventType`, `userId`, `orderId`, `ipAddress`, `from`,
`to`, `page`, and `limit`. Dates use `YYYY-MM-DD`; page size is capped at 100.
Sensitive metadata keys are removed before storage and from API responses.
Invalid bodies, query filters, and route parameters return a structured `400`
response.

Authentication outcomes, authorization denials, invalid authentication
attempts, and authentication rate limits are recorded without passwords,
bearer tokens, or raw login identifiers. Audit and security-event endpoints
are protected by server-side role checks; frontend route guards are an
additional user-experience measure, not an authorization boundary.

The Week 2 voucher allocation endpoint remains available for compatibility.
The Week 3 monitoring layer understands both its legacy `ACTIVE`/`REDEEMED`
statuses and the domain statuses used by Student 3's voucher/order work. The
dashboard and escrow endpoints only read operational records; they do not
change voucher, order, escrow, or clearing data.

## Week 3 NIB operations control layer

The five operator pages are available at `/operator/dashboard`,
`/operator/suppliers`, `/operator/vouchers`, `/operator/orders`, and
`/operator/escrow`. The operator audit and security-event pages are available
at `/operator/audit-logs` and `/operator/security-events`. Security events can
be filtered by type, date, user, order, and IP; sensitive metadata is redacted
from API responses. The frontend route guard is supplementary; the server
authenticates and authorizes every `/api/ops/*` request as
`NIB_SYSTEM_OPERATOR`.

Supplier verification and unverification update the profile and write an
`AuditLog` entry in one transaction. Operator supplier responses deliberately
omit bank account numbers. The beneficiary catalog endpoint is role-protected
and queries only active products whose supplier is verified.

Week 3 adds `StartupProfile`, `SupplierProfile`, `Product`, `Order`,
`OrderItem`, `DeliveryHandshake`, `EscrowTransaction`, and `Notification`
models. It adds optional startup and expiry fields to the existing voucher
table and expands the voucher status enum without removing Week 2 status
values. Its migration is additive to the Week 2 schema. Do not apply
Student 3's full-rewrite migration alongside this branch: that migration uses
different table names and would create duplicate user/voucher domain tables.
Coordinate the final team merge so all student branches use the reconciled
Week 3 schema and migration.

Operational notifications are written for supplier sign-ups, suspicious OTP
security events, repeated failed-login spikes (five failures in 15 minutes,
with a one-hour cooldown), and orders waiting for a delivery handshake beyond
`HANDSHAKE_PENDING_ALERT_MINUTES` (default 60). The server checks pending
handshake orders at startup and every five minutes. The delivery-confirmation
route records suspicious and brute-force events through `recordSecurityEvent`.

Import `server/postman/NIB-Connect-Week1.postman_collection.json` for
authentication and Week 3/4 operator request examples. Set `operatorToken` and,
for supplier decisions, `supplierId` to values from a local development
database. The collection contains empty token/password variables, not
credentials.

## Week 4 security-event review

The operator security-event page is available at `/operator/security-events`.
It provides paginated filtering by event type, date range, user ID, order ID,
and IP address, with a details view for each event. Apply the additive Week 4
security-event migration before using the new order and IP filters:

```sh
npx prisma migrate deploy
npm run db:generate
```

`POST /api/orders/:id/confirm-delivery` accepts a six-digit OTP from the owning
startup beneficiary only. Supplier and operator requests are denied. Submitted
codes are SHA-256 hashed for handshake records and compared in constant time;
the order stores only the issued OTP hash and expiry. Five failed attempts
lock the order for ten minutes. Per-order, per-user, and per-IP attempt limits
are enforced, and successful confirmation atomically marks the order cleared,
settles its committed voucher, and records the escrow transactions.

The local demo clearing adapter is disabled in production. A production
deployment must inject a real idempotent clearing adapter through `createApp`;
without one, confirmation fails closed with a service-unavailable response.
This branch consumes the OTP hash and expiry written by the delivery workflow;
it does not issue or deliver OTPs. See
[docs/student4-week4-otp-security.md](./docs/student4-week4-otp-security.md)
for the API contract, migration, and validation steps.

## Week 5 operator administration

The operator can search and view accounts at `/operator/users`, activate or
deactivate accounts, expire overdue allocated vouchers from the voucher
monitoring page, and review personal alerts at `/operator/notifications`.
User status changes and each voucher expiry are written to the audit log in
the same database transaction. An operator cannot deactivate their own
account. Login rejects deactivated accounts, and protected API requests using
their existing tokens return `403`.

`GET /api/ops/users` supports `search`, `role`, `status`, `page`, and `limit`.
`GET /api/ops/users/:id` returns a safe account detail view. Operator-only
`PATCH /api/ops/users/:id/activate` and `/deactivate` manage account status.
`POST /api/ops/vouchers/expire-overdue` expires only `ALLOCATED` vouchers
whose `expiresAt` is in the past, with one audit entry for each update.

Authenticated users can only read and mark their own notifications through
`GET /api/notifications`, `PATCH /api/notifications/:id/read`, and
`PATCH /api/notifications/read-all`. The operator notification center shows
the unread count and supports type filtering. Scheduled alerts flag supplier
profiles pending verification for more than 24 hours and active/allocated
vouchers expiring within seven days; duplicate alerts are suppressed per
supplier or voucher.

The audit viewer supports actor name/email, action, entity type, entity ID,
date-range filters, pagination, and metadata display. Reconciliation remains
read-only at `/operator/reconciliation` and `GET /api/ops/reconciliation`.
It compares voucher, order, and successful escrow records, flags stale
beneficiary handshakes using `HANDSHAKE_PENDING_ALERT_MINUTES`, and never
changes financial data. The endpoint follows the published Student 3 response
shape while using this branch's Prisma schema; reconcile schema and clearing
contracts before combining student branches.

See [docs/rbac-matrix.md](./docs/rbac-matrix.md) for role policy and scope
notes.
