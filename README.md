# NIB-Connect

## Escrow and Clearing Gateway Module

*Student 3: Escrow and Clearing Gateway Developer.* Full design notes: [docs/student3-escrow-domain.md](docs/student3-escrow-domain.md).

### Module purpose
The financial core of NIB-Connect. It makes sure money in the closed loop can only move one way:
a voucher is allocated, committed to an order, and the supplier is paid **only after the beneficiary
confirms delivery with a one-time code (OTP)**. Every money step runs in a database transaction, so nothing
is ever half-done, and a reconciliation check proves that vouchers, orders and escrow records agree.

### Database models (Prisma, MySQL)
| Model | Role |
|---|---|
| `Voucher` | ring-fenced purchase credit for a startup (`ALLOCATED → COMMITTED_TO_ORDER → REDEEMED_AND_SETTLED`) |
| `Order` / `OrderItem` | what was bought, amounts (`grossAmount`, `discountApplied`, `netAmountToPay`), status, waybill, OTP **hash** and expiry |
| `DeliveryHandshake` | audit record of every OTP attempt (hash, user, IP, success, message) |
| `EscrowTransaction` | double-entry ledger: DEBIT from the voucher, CREDIT to the supplier, unique references |

Migrations: `server/prisma/migrations/` (`add_escrow_domain_models`, `week5_cancellation_and_otp_reissue`).

### Voucher lifecycle
`ALLOCATED` (operator allocates) → `COMMITTED_TO_ORDER` (startup places an order) → `REDEEMED_AND_SETTLED`
(delivery confirmed and supplier paid). Cancelling a `PLACED` order returns the voucher to `ALLOCATED`.

### Order lifecycle
`PLACED → DISPATCHED_IN_TRANSIT → DELIVERED_PENDING_HANDSHAKE → VERIFIED_AND_CLEARED`, plus `PLACED → CANCELLED`.
Any other move is rejected (`409`). Every transition uses a conditional update, so double clicks and
simultaneous requests cannot both succeed.

### OTP handshake
When the supplier marks an order arrived, a random 6-digit OTP is generated, **only its SHA-256 hash** is stored
with an expiry (default 10 min), and it is sent to the beneficiary (mock SMS). On `confirm-delivery` the
submitted OTP is hashed and compared in constant time inside one Prisma transaction that also: moves the order
to `VERIFIED_AND_CLEARED`, the voucher to `REDEEMED_AND_SETTLED`, calls the mock NIB ledger and writes the
escrow DEBIT and CREDIT. If anything fails, everything rolls back. Replays (`409`), expired OTPs (`400`) and
brute force (locked after 5 wrong tries, `429`) are blocked, and every attempt is audited.

### Mock NIB ledger
`server/src/services/nibLedgerService.js` stands in for NIB Bank. It returns an `NIB-…` reference, is idempotent
per order (a retry can never pay twice), and `MOCK_LEDGER_FAIL_RATE` simulates bank failures to prove rollback.
Supplier bank accounts are only ever shown masked (`****6789`).

### Reconciliation
`GET /api/ops/reconciliation` compares vouchers, orders and escrow and lists mismatches (e.g. cleared order
without a supplier credit, duplicate credit, committed voucher without an order). Healthy data: `balanced: true`.

### Reporting (EU MEAL, blueprint section 4)
`GET /api/reports/weekly-allocation-stream` runs the blueprint SQL (week × sector: gross voucher value,
socio-economic savings, cleared ETB). Also `sector-summary`, `region-summary`, `order-status-summary`.
All numbers come from database records.

### API endpoints
| Method | Endpoint | Who |
|---|---|---|
| POST | `/api/vouchers/allocate` | NIB operator |
| GET | `/api/vouchers` · `/api/vouchers/me` · `/api/vouchers/:id` | operator/EU · startup · owner/operator/EU |
| POST | `/api/orders` | startup owner |
| GET | `/api/orders/:id` · `/api/orders/:id/lifecycle` | owner startup, order's supplier, operator, EU |
| POST | `/api/workflow/orders/:id/dispatch` · `/mark-arrived` | the order's supplier (also callable as service functions) |
| POST | `/api/orders/:id/confirm-delivery` | beneficiary owner |
| GET | `/api/orders/:id/clearing-receipt` | owner startup, order's supplier, operator, EU |
| POST | `/api/orders/:id/cancel` | owner startup, order's supplier, operator (PLACED only) |
| GET | `/api/escrow/transactions` · `/api/escrow/transactions/:orderId` | operator/EU: all · supplier: own credits · startup: own debits |
| GET | `/api/escrow/monitor-summary` · `/api/escrow/clearing-overview` | operator, EU |
| GET | `/api/ops/reconciliation` | operator, EU |
| POST | `/api/ops/orders/:id/retry-clearing` | operator (issues a new OTP; never pays by itself) |
| GET | `/api/reports/weekly-allocation-stream` · `sector-summary` · `region-summary` · `order-status-summary` | operator, EU |
| GET | `/api/health` | anyone (includes database status) |
| GET | `/api/dev/*` | **development only**, 404 in production |

Internal React pages: `/internal/escrow-tester`, `/internal/order-lifecycle`, `/internal/clearing-monitor`,
`/internal/reconciliation`. Reusable components for teammates: `OrderTimeline`, `ConfirmDeliveryForm`,
`ClearingReceipt`, `EscrowTransactionsTable`.

### Running and deploying the backend
```bash
cd server
npm install                 # also runs "prisma generate"
npm run migrate:deploy      # npx prisma migrate deploy
npm run db:seed             # test data; refuses when NODE_ENV=production unless ALLOW_SEED_RESET=true
npm run dev                 # or: npm start
```

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | `mysql://user:password@host:3306/nib_connect`. On MySQL 8 add `?allowPublicKeyRetrieval=true` if you see "RSA public key is not available" |
| `PORT` | no (5000) | API port |
| `NODE_ENV` | yes in production | `production` disables the dev login, `/api/dev/*`, OTP printing and operator OTP confirmation |
| `OTP_EXPIRY_MINUTES` | no (10) | OTP lifetime |
| `OTP_MAX_FAILED_ATTEMPTS` | no (5) | wrong OTPs before a handshake is locked |
| `MOCK_LEDGER_FAIL_RATE` | no (0) | 0–1, simulated bank failures; keep `0` for demos |
| `TRUST_PROXY` | behind a proxy | e.g. `1`, so audit records store the real client IP |
| `JWT_SECRET` | with Student 4's login | used by the JWT middleware, never committed |

Secrets live only in `server/.env`, which is git-ignored.

### Test instructions
```bash
cd server
npm run test:escrow                                    # 45 unit tests, no database needed
npx tsx prisma/seed.js && npm run dev                  # then, in another terminal:
npm run test:e2e -- http://localhost:5000/api          # full closed loop, 36 checks
npx tsx scripts/print-test-ids.js > /tmp/ids.env
bash scripts/curl-smoke-test.sh /tmp/ids.env http://localhost:5000/api   # 199 API checks
```
Postman: `server/postman/NIB-Connect-Student3.postman_collection.json`. Results and the required Week 6 test
scenarios: [docs/student3-final-test-plan.md](docs/student3-final-test-plan.md).

### Known limitations
- **Temporary login:** routes use a dev `x-user-id` login until Student 4's JWT login is merged (one import in
  `server/src/middleware/auth.js`). In production that dev login is switched off, so the JWT merge is required
  before a live deployment can serve authenticated requests.
- **Simulated services:** the NIB ledger and SMS are mocks. The mock ledger's idempotency memory and the dev OTP
  store reset when the server restarts (the database's unique escrow references still prevent double payment).
- **One voucher per order:** a voucher is fully redeemed by one order; any unused balance is not carried over.
- **Cancellation:** only from `PLACED` (no reverse logistics for dispatched goods).
- **Security and audit hooks:** `handshakeSecurityHook.js` and `escrowAuditHook.js` only log until they are connected to
  Student 4's `recordSecurityEvent` / `recordAuditLog`.
- **Merging:** this server uses ES modules, while some teammates' branches use CommonJS and their own Prisma schema;
  the branches need a planned merge into `main`.
- **Runtime:** it runs with `tsx` because the generated Prisma client is TypeScript.
- **Scale:** reconciliation reads all open/cleared orders in one pass. That is fine for the pilot, but at 50,000
  businesses it should be paginated or scheduled.

### Screenshots
Add the final closed-loop screenshots to `docs/screenshots/` (voucher allocated, order placed, dispatched,
arrived with OTP expiry, OTP confirmed, receipt, escrow transactions, reconciliation, weekly stream).
