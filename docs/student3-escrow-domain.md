# Student 3: Escrow Domain Model

**Author:** Metaniya Shiferaw, Escrow and Clearing Gateway Developer

## Purpose
This module is the financial engine of NIB-Connect. It controls vouchers, orders,
the delivery OTP handshake, and escrow clearing, so that a supplier is paid only
after the beneficiary confirms delivery.

## Voucher lifecycle
`ALLOCATED` -> `COMMITTED_TO_ORDER` -> `REDEEMED_AND_SETTLED`

| Status | Meaning |
|---|---|
| ALLOCATED | Operator gave the startup a spending allowance. Not yet used. |
| COMMITTED_TO_ORDER | The voucher is locked for one specific order. |
| REDEEMED_AND_SETTLED | The beneficiary confirmed delivery and the supplier was paid. |

A cancelled order returns its voucher to ALLOCATED (Week 5).

## Order lifecycle
`PLACED` -> `DISPATCHED_IN_TRANSIT` -> `DELIVERED_PENDING_HANDSHAKE` -> `VERIFIED_AND_CLEARED`

| Status | Meaning |
|---|---|
| PLACED | Startup created the order; voucher committed; stock reduced. |
| DISPATCHED_IN_TRANSIT | Supplier shipped; waybill code issued. |
| DELIVERED_PENDING_HANDSHAKE | Goods arrived; OTP generated and waiting for the beneficiary. |
| VERIFIED_AND_CLEARED | Correct OTP entered; supplier settled. |

## Relationship between Order, Voucher, and EscrowTransaction
- One Voucher funds at most one Order (`Order.voucherId` is unique).
- One Order has many OrderItems (one per product line).
- One Order has many EscrowTransactions: a DEBIT (funds leaving the voucher
  commitment) and a CREDIT (supplier settlement).
- One Order has many DeliveryHandshake rows: a log of every OTP attempt,
  successful or not.

## Why Prisma transactions are required
Settlement changes several records at once: the order status, the voucher status,
the escrow records, and the ledger call. A Prisma transaction makes these succeed
or fail together. Without it, a crash could mark a voucher as spent without paying
the supplier, or pay the supplier twice.

## How the OTP is stored securely
The OTP is a random 6-digit code. Only its SHA-256 hash is saved in
`Order.otpSecureHash`, together with an expiry time (`otpExpiresAt`). The plain OTP
is never stored. When the beneficiary submits an OTP, the system hashes it and
compares the two hashes. SHA-256 is one-way, so a leaked database does not reveal
any OTP.

## How mock ledger clearing works
There is no real bank integration. A service (`nibLedgerService.js`, built in
Week 4) simulates NIB Bank: it receives the destination account and amount and
returns a success response with a reference ID. This lets us test the whole
settlement flow. A configurable failure rate (`MOCK_LEDGER_FAIL_RATE`) lets us
test rollback behavior.

## Week 1 deliverables
- Prisma schema: Voucher, Order, OrderItem, DeliveryHandshake, EscrowTransaction,
  plus supporting Product and enums
- MySQL migration `add_escrow_domain_models`
- Seed data covering all voucher and order states
- Utilities: `otp.js`, `money.js`, `reference.js`
- Skeleton: `clearingGateway.js`
- API: `GET /api/escrow/monitor-summary`
---

# Week 3: Order State Machine and OTP Generation

## Allowed order transitions
Defined once in `server/src/services/orderWorkflowService.js` (`allowedTransitions`)
and enforced by `assertValidTransition(current, next)`:

| From | Allowed to |
|---|---|
| `PLACED` | `DISPATCHED_IN_TRANSIT`, `CANCELLED` |
| `DISPATCHED_IN_TRANSIT` | `DELIVERED_PENDING_HANDSHAKE`, `CANCELLED` |
| `DELIVERED_PENDING_HANDSHAKE` | `VERIFIED_AND_CLEARED` |
| `VERIFIED_AND_CLEARED` | none (final) |
| `CANCELLED` | none (final) |

Anything else is rejected with HTTP `409` and a clear message, for example
`Only orders with status DISPATCHED_IN_TRANSIT can be marked as arrived.`

## Dispatch (`PLACED -> DISPATCHED_IN_TRANSIT`)
- Only the order's own supplier may dispatch it (`403` otherwise).
- A waybill code `WB-YYYYMMDD-XXXXXX` is generated (`utils/waybill.js`, 3 random bytes).
  `Order.waybillCode` is `@unique`; if the database ever rejects a duplicate, a new
  code is generated and the dispatch is retried (up to 5 times).
- `dispatchedAt` is set.

## Mark arrived (`DISPATCHED_IN_TRANSIT -> DELIVERED_PENDING_HANDSHAKE`)
- Only the order's own supplier, only from `DISPATCHED_IN_TRANSIT`.
- A 6-digit OTP is generated with `crypto.randomInt` (not `Math.random`).
- Only its **SHA-256 hash** is saved in `Order.otpSecureHash`. The plain OTP is never stored.
- `otpExpiresAt = arrivedAt + OTP_EXPIRY_MINUTES` (env variable, default 10).
- The mock SMS is "sent" **after** the database change is committed
  (`services/otpDeliveryService.js`).

## Race-condition safety
Each transition updates the row with a status condition, e.g.
`updateMany({ where: { id, status: "PLACED" }, ... })`. If two requests arrive at the
same time, only one finds the row still in the old status; the other gets
`count === 0` and fails with `409`. This also guarantees the OTP is generated
**only once per arrival**.

## Mock OTP delivery (development only)
- Outside production the server prints: `Mock SMS to +2519...: Your NIB-Connect delivery OTP is 123456`.
- The latest OTP per order is also kept **in server memory** (never MySQL) and can be read by an
  operator at `GET /api/dev/orders/:id/mock-otp`. It is lost when the server restarts.
- With `NODE_ENV=production`: nothing with the OTP is printed and every `/api/dev/*` route returns `404`.

## Week 3 API endpoints

| Method | Endpoint | Who | Purpose |
|---|---|---|---|
| POST | `/api/workflow/orders/:id/dispatch` | `TIER1_SUPPLIER` (owner) | Dispatch, generates waybill |
| POST | `/api/workflow/orders/:id/mark-arrived` | `TIER1_SUPPLIER` (owner) | Arrive, generates hashed OTP |
| GET | `/api/orders/:id/lifecycle` | owner startup, owner supplier, operator, EU officer | Status timeline |
| GET | `/api/dev/orders/:id/mock-otp` | `NIB_SYSTEM_OPERATOR`, dev only | Read mock OTP for testing |

Example `GET /api/orders/:id/lifecycle` response:
```json
{
  "success": true,
  "data": {
    "orderId": "order-uuid",
    "currentStatus": "DELIVERED_PENDING_HANDSHAKE",
    "waybillCode": "WB-20261130-2B2A77",
    "otpExpiresAt": "2026-11-30T21:03:00.000Z",
    "timeline": [
      { "status": "PLACED", "at": "2026-11-30T20:53:00.000Z" },
      { "status": "DISPATCHED_IN_TRANSIT", "at": "2026-11-30T20:53:10.000Z", "waybillCode": "WB-20261130-2B2A77" },
      { "status": "DELIVERED_PENDING_HANDSHAKE", "at": "2026-11-30T20:53:20.000Z",
        "otpExpiresAt": "2026-11-30T21:03:20.000Z", "otpExpired": false }
    ],
    "handshakeAttempts": []
  }
}
```
The response never contains the OTP or `otpSecureHash`.

## Internal React page
`/internal/order-lifecycle`: pick an order, see its timeline, try dispatch / mark-arrived as
different users (blocked attempts are listed), and in dev mode reveal the mock OTP.

---

# For teammates: how to plug into Student 3's code

### Student 2 (supplier module): call the services, don't copy them
```js
import { dispatchOrder, markOrderArrived } from "../services/orderWorkflowService.js";

// supplierId may be the SupplierProfile id OR the supplier's User id (req.user.id)
const order = await dispatchOrder(req.params.id, req.user.id);
const arrived = await markOrderArrived(req.params.id, req.user.id);
```
Both throw `AppError` with `err.status` (400/403/404/409) and a user-friendly `err.message`.
Return them as `res.status(err.status).json({ success: false, message: err.message })`.
They return a safe summary: `id, status, waybillCode, dispatchedAt, arrivedAt, otpExpiresAt`
(never the OTP).

### Students 1, 2, 4 (React): reuse the timeline
```jsx
import OrderTimeline from "../../components/OrderTimeline";
import { useOrderLifecycle } from "../../hooks/useOrderLifecycle";

const { lifecycle, loading, error, reload } = useOrderLifecycle(orderId);
return <OrderTimeline lifecycle={lifecycle} />;
```
- `services/orderLifecycleService.js` uses the shared `services/api.js`, so once the JWT
  interceptor is in `api.js` the token is sent automatically. No dev headers in real pages.
- `OrderTimeline` is display-only and accepts `className` and `showHandshakeAttempts={false}`.
- Shared helpers: `utils/orderLifecycle.js` (`ORDER_STEPS`, `formatDateTime`).

### Student 4 (auth): switching from the dev login to JWT
All Student 3 routes import `authenticate` / `requireRole` from
`server/src/middleware/auth.js`. To switch, change the one import there to the JWT
`authenticate`. `attachProfiles` (same file) then loads `req.user.startupProfile` /
`req.user.supplierProfile`, which Student 3's ownership checks need and the JWT
middleware does not load.

### Environment variables used by Student 3
| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | required | MySQL connection. If MySQL 8 says "RSA public key is not available", add `?allowPublicKeyRetrieval=true` locally |
| `PORT` | `5000` | API port |
| `OTP_EXPIRY_MINUTES` | `10` | OTP lifetime after mark-arrived |
| `NODE_ENV` | (unset) | `production` disables dev login, `/api/dev/*` and OTP printing |

## Week 3 deliverables
- `services/orderWorkflowService.js`: state machine, `dispatchOrder`, `markOrderArrived`
- `utils/waybill.js`, `utils/lifecycle.js`, `services/otpDeliveryService.js`
- `middleware/auth.js`: single switch point for login
- APIs: dispatch, mark-arrived, lifecycle, dev mock OTP
- React: `/internal/order-lifecycle`, reusable `OrderTimeline`, `useOrderLifecycle`, `orderLifecycleService`
- Seed: adds a `DISPATCHED_IN_TRANSIT` order and a second supplier for testing
- Tests: `docs/student3-week3-tests.md`, Postman: `server/postman/NIB-Connect-Student3.postman_collection.json`

---

# Week 4: Cryptographic Handshake Gateway and Mock NIB Ledger Clearing

## What happens when the beneficiary submits the OTP
`processDeliveryHandshake(orderId, otp, ip, userId, options)` in
`server/src/services/clearingGateway.js` runs ONE Prisma transaction:

1. Load the order. If `expectedStartupId` is given, the order must belong to that beneficiary (`403`).
2. **Replay protection:** `VERIFIED_AND_CLEARED` → `409 Order has already been verified and cleared.`
3. Status must be `DELIVERED_PENDING_HANDSHAKE` (`409 Order is not ready for delivery handshake.`).
4. **Brute-force lock:** after `OTP_MAX_FAILED_ATTEMPTS` (default 5) wrong OTPs → `429`.
5. OTP must be 6 digits (`400`).
6. **Expiry** is checked *before* the hash, so an expired OTP is never confirmed as correct (`400 OTP expired.`).
7. SHA-256 of the submitted OTP is compared with `otpSecureHash` in constant time (`400 Invalid OTP. Please try again.`).
8. **Duplicate settlement guard:** an existing successful CREDIT → `409 Duplicate settlement prevented.`
9. Conditional updates: order `DELIVERED_PENDING_HANDSHAKE → VERIFIED_AND_CLEARED` (+`clearedAt`),
   voucher `COMMITTED_TO_ORDER → REDEEMED_AND_SETTLED`. If a parallel request got there first, `count = 0` → `409`.
10. Call the **mock NIB ledger**. Failure → `502 Ledger transfer failed. Please try again.`
11. Write two escrow rows: DEBIT `ESC-DBT-<orderId>` and CREDIT `<nibReferenceId>` (both `reference` values are unique).
12. Write a successful `DeliveryHandshake` row and return the receipt.

If **any** step fails, the whole transaction rolls back: the order stays
`DELIVERED_PENDING_HANDSHAKE`, the voucher stays `COMMITTED_TO_ORDER`, and no escrow row exists.

## Audit of every attempt
Successful attempts are recorded inside the transaction. Failed attempts (wrong OTP, expired, replay,
locked, ledger failure, wrong user) are recorded **after** the rollback in a separate write, because a row
written inside a rolled-back transaction disappears with it. Each `DeliveryHandshake` row stores
`orderId, submittedByUserId, phoneNumber, otpHash (SHA-256, never the plain OTP), ipAddress, success, message, attemptedAt`.
Suspicious cases (brute force, replay, someone else's order) are also reported through
`services/handshakeSecurityHook.js` for Student 4's security events.

## How double settlement is made impossible (four layers)
1. Status guard + conditional `updateMany ... where status = DELIVERED_PENDING_HANDSHAKE`
2. Explicit "existing CREDIT" check inside the transaction
3. Unique `EscrowTransaction.reference` (`ESC-DBT-<orderId>` can exist only once)
4. The mock ledger is idempotent: the same order always gets the same NIB reference

Tested: 5 simultaneous correct OTP submissions → exactly one `200`, four `409`, one DEBIT and one CREDIT.

## Mock NIB ledger (`services/nibLedgerService.js`)
`executeNibLedgerClearing({ destinationAccount, clearingValueETB, referenceToken })` returns
`{ success: true, nibReferenceId: "NIB-<timestamp>-<id>", ... }` or `{ success: false, message }`.
`MOCK_LEDGER_FAIL_RATE` (0–1, default 0) makes new clearings fail, to test rollback.
`maskAccountNumber("1000123456789")` → `****6789`: bank accounts are never sent to the frontend in full.

## Week 4 API endpoints

| Method | Endpoint | Who | Purpose |
|---|---|---|---|
| POST | `/api/orders/:id/confirm-delivery` | beneficiary owner (operator only outside production) | Submit `{ "otp": "123456" }` |
| GET | `/api/orders/:id/clearing-receipt` | owner startup, owner supplier, operator, EU | Receipt of a cleared order |
| GET | `/api/escrow/transactions` | operator/EU: all · supplier: own CREDITs · startup: own DEBITs | `?direction=&orderId=&page=&limit=` |
| GET | `/api/escrow/transactions/:orderId` | same rules, order must be theirs | Escrow rows of one order |
| GET | `/api/escrow/clearing-overview` | operator, EU | Awaiting handshake + recently cleared |
| GET | `/api/escrow/monitor-summary` | operator, EU (now requires login) | Counts per status |

Success response of `confirm-delivery`:
```json
{
  "success": true,
  "message": "Delivery handshake verified. Escrow cleared.",
  "data": {
    "orderId": "order-uuid",
    "status": "VERIFIED_AND_CLEARED",
    "voucherStatus": "REDEEMED_AND_SETTLED",
    "clearingReference": "NIB-1796062456018-8DB74F1B0B",
    "settledAmount": "1800.00",
    "clearedAt": "2026-11-30T18:14:16.000Z"
  }
}
```

| Failure | HTTP | message |
|---|---|---|
| wrong OTP | 400 | `Invalid OTP. Please try again.` |
| not 6 digits | 400 | `OTP must be exactly 6 digits.` |
| expired | 400 | `OTP expired.` |
| replay / already cleared | 409 | `Order has already been verified and cleared.` |
| wrong status | 409 | `Order is not ready for delivery handshake.` |
| not your order | 403 | `You can only confirm delivery of your own order.` |
| too many wrong OTPs | 429 | `Too many failed OTP attempts. Contact NIB operations.` |
| ledger down | 502 | `Ledger transfer failed. Please try again.` |

## Internal React page: `/internal/clearing-monitor`
Orders awaiting handshake (OTP expiry, failed tries), confirm delivery with the OTP, a dev-only
"Show mock OTP" box (not in production builds), the clearing receipt, recently cleared orders and recent
escrow transactions.

## Viva: "How does the system prevent a supplier from being paid before the beneficiary confirms delivery?"
The order stays `DELIVERED_PENDING_HANDSHAKE` until the beneficiary submits the correct OTP. The OTP is
verified against its SHA-256 hash inside a Prisma transaction. Only after that does the system move the order
to `VERIFIED_AND_CLEARED`, the voucher to `REDEEMED_AND_SETTLED`, call the mock NIB ledger and create the
escrow DEBIT/CREDIT. If any step fails the transaction rolls back, so the supplier cannot be paid early or twice.

## For teammates (Week 4 additions)

**Student 1: beneficiary OTP screen**
```jsx
import ConfirmDeliveryForm from "../../components/ConfirmDeliveryForm";
import ClearingReceipt from "../../components/ClearingReceipt";
import { clearingService } from "../../services/clearingService";

<ConfirmDeliveryForm orderId={order.id} onCleared={async (result) => {
  setReceipt(await clearingService.getClearingReceipt(result.orderId));
}} />
<ClearingReceipt receipt={receipt} />
```

**Student 2: supplier settlements:** `clearingService.listEscrowTransactions()` (the server returns only that
supplier's CREDITs) + `<EscrowTransactionsTable transactions={rows} />`, or call
`GET /api/escrow/transactions` from the backend.

**Student 4: security events:** replace the body of `reportHandshakeSecurityEvent` in
`server/src/services/handshakeSecurityHook.js` with your `recordSecurityEvent(...)`; the event types already
match your dashboard (`SUSPICIOUS_OTP_ATTEMPT`, `OTP_BRUTE_FORCE_SUSPECTED`). Failed attempts are in `DeliveryHandshake`.

**Student 5: compliance:** escrow rows are in `EscrowTransaction` (DEBIT/CREDIT, `amount`, `reference`);
operators and EU officers can read them all through `GET /api/escrow/transactions`.

### New environment variables
| Variable | Default | Purpose |
|---|---|---|
| `MOCK_LEDGER_FAIL_RATE` | `0` | Fraction of new ledger clearings that fail (testing rollback). Keep `0` for demos |
| `OTP_MAX_FAILED_ATTEMPTS` | `5` | Wrong OTPs allowed per order before the handshake is locked |

### Known limitation (to fix in Week 5)
An order locked by too many wrong OTPs, or whose OTP expired, stays `DELIVERED_PENDING_HANDSHAKE`.
Week 5's operator `retry-clearing` endpoint will add OTP regeneration for these.

## Week 4 deliverables
- `services/clearingGateway.js` (complete), `services/nibLedgerService.js`, `services/handshakeSecurityHook.js`
- `controllers/clearingController.js`, routes in `orderRoutes.js` / `escrowRoutes.js`
- React: `/internal/clearing-monitor`, reusable `ConfirmDeliveryForm`, `ClearingReceipt`, `EscrowTransactionsTable`, `clearingService`
- Seed: adds an order with an expired OTP (`654321`)
- Tests: `docs/student3-week4-tests.md`; Postman collection updated

---

# Week 5: Cancellation, Reconciliation and EU Reporting

## Order cancellation and voucher release: `POST /api/orders/:id/cancel`
Body: `{ "reason": "Beneficiary changed order requirement." }` (3–500 characters).

| Who | Can cancel |
|---|---|
| `WOMEN_STARTUP_OWNER` | own orders |
| `TIER1_SUPPLIER` | orders placed with them |
| `NIB_SYSTEM_OPERATOR` | any order (stuck/exceptional cases) |

Only `PLACED` orders can be cancelled. Dispatched goods would need reverse logistics, which the MVP does not
have (`409 Only orders with status PLACED can be cancelled.`). In ONE Prisma transaction
(`cancelOrder` in `services/orderWorkflowService.js`):

1. Order `PLACED → CANCELLED` with `cancelReason` and `cancelledAt` (conditional update, so a double click or
   cancel-vs-dispatch race cannot both succeed; tested with 3 simultaneous cancels → one `200`, two `409`).
2. Voucher `COMMITTED_TO_ORDER → ALLOCATED`. The order's `voucherId` is set to `null` (it is unique, so the
   voucher can be used for a new order) and kept in `releasedVoucherId` for audit.
3. Stock of every order item is restored (`increment`).
4. After commit, an audit event `ORDER_CANCELLED` is emitted (`services/escrowAuditHook.js`).

A cancelled order can never be dispatched, confirmed or cancelled again (`409`).

## Failed clearing simulation
Set `MOCK_LEDGER_FAIL_RATE=1` (or `0.2` for 20%). When the ledger fails during the handshake the whole
transaction rolls back: order stays `DELIVERED_PENDING_HANDSHAKE`, voucher stays `COMMITTED_TO_ORDER`, no
escrow rows. The failed attempt is still saved in `DeliveryHandshake` because it is written **after** the
rollback (Week 4 design). Response: `502 Ledger transfer failed. Please try again.` The beneficiary simply
submits the same OTP again once the ledger is back (tested).

## Operator retry-clearing: `POST /api/ops/orders/:id/retry-clearing`
For orders stuck in `DELIVERED_PENDING_HANDSHAKE` because the OTP **expired**, was **locked** after too many
wrong tries, or ran out while the ledger was down. It issues a **new OTP** (hash only, new expiry,
`otpIssuedAt` resets the wrong-OTP counter) and sends the mock SMS. It does **not** pay anyone: the
beneficiary must confirm with the new OTP, so "supplier is paid only after the beneficiary's OTP" still holds.
Double settlement is prevented: it refuses with `409 Order already settled.` if the order is cleared or a
CREDIT already exists, and the clearing itself is idempotent (Week 4's four layers).
Audit event: `DELIVERY_OTP_REISSUED`.

## Reconciliation: `GET /api/ops/reconciliation` (operator, EU officer)
`services/reconciliationService.js`, read-only. Returns counts (`committedVouchers`, `placedOrders`,
`dispatchedOrders`, `pendingHandshakeOrders`, `clearedOrders`, `cancelledOrders`, `escrowDebits`,
`escrowCredits`), money totals (`clearedNetETB`, `escrowDebitETB`, `escrowCreditETB`, `inEscrowETB`),
`balanced: true/false` and the list of `mismatches`:

| Type | Meaning |
|---|---|
| `VOUCHER_COMMITTED_WITHOUT_ORDER` | voucher committed but no open order uses it |
| `VOUCHER_SETTLED_WITHOUT_CLEARED_ORDER` | voucher redeemed but its order is not cleared |
| `ORDER_ACTIVE_WITHOUT_COMMITTED_VOUCHER` | open order whose voucher is missing / not committed |
| `ORDER_CLEARED_WITHOUT_ESCROW_CREDIT` | cleared order, supplier never credited |
| `ORDER_CLEARED_WITHOUT_ESCROW_DEBIT` | cleared order, no escrow debit |
| `ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT` | cleared order, voucher not `REDEEMED_AND_SETTLED` |
| `ESCROW_CREDIT_ON_UNCLEARED_ORDER` | supplier credited but order not cleared |
| `DUPLICATE_ESCROW_CREDIT` | more than one CREDIT for an order (double settlement) |
| `ESCROW_AMOUNT_MISMATCH` | escrow amount differs from `netAmountToPay` |

The seed data is balanced. To demo mismatches: `npx tsx scripts/create-demo-mismatches.js` (dev only,
refuses in production), then re-seed to undo.

## EU reporting (blueprint section 4): `services/escrowReportingService.js`
Named `escrowReportingService.js` so it does not clash with Student 5's `reportingService.js`.
Field names and the `startDate` / `endDate` (YYYY-MM-DD) filters match Student 5's, so both return the same
shape. Optional `excludeCancelled=true` leaves out cancelled orders (the blueprint SQL predates `CANCELLED`).

| Endpoint (operator, EU officer) | Returns |
|---|---|
| `GET /api/reports/weekly-allocation-stream` | blueprint SQL: `euReportingWeek`, `marketSector`, `grossVoucherValueETB`, `socioEconomicSavingsETB`, `clearedETB` |
| `GET /api/reports/sector-summary` | per sector: `totalOrders`, `clearedOrders`, `cancelledOrders`, `startups`, `grossValue`, `savings`, `clearedETB` |
| `GET /api/reports/region-summary` | the same per region |
| `GET /api/reports/order-status-summary` | every status with `orders`, `grossValue`, `netValue` |

The weekly stream is the blueprint query run with `prisma.$queryRaw` (parameterised, no string building):
```sql
SELECT DATE_FORMAT(o.createdAt, '%Y-%u') AS euReportingWeek, sp.sector AS marketSector,
       SUM(o.grossAmount) AS grossVoucherValueETB, SUM(o.discountApplied) AS socioEconomicSavingsETB,
       SUM(CASE WHEN o.status = 'VERIFIED_AND_CLEARED' THEN o.netAmountToPay ELSE 0 END) AS clearedETB
FROM `Order` o JOIN StartupProfile sp ON o.startupId = sp.id
GROUP BY DATE_FORMAT(o.createdAt, '%Y-%u'), sp.sector;
```
Tested against the database: the weekly stream's gross and cleared totals equal the totals of all orders.

## Internal React page: `/internal/reconciliation`
Reconciliation summary (balanced or not, counts, money totals), mismatch list, weekly allocation stream with
CSV download, sector and region summaries (CSV), orders by status, date filters and refresh. Also new:
a **Cancel order** action on `/internal/order-lifecycle` and a **Reissue OTP** action on
`/internal/clearing-monitor` for expired or locked handshakes.

## Schema change (migration `week5_cancellation_and_otp_reissue`)
Three nullable columns on `Order`: `cancelledAt`, `releasedVoucherId`, `otpIssuedAt`. Additive only: no
existing data changes.

## For teammates (Week 5 additions)
- **Student 1 / Student 2:** `reconciliationService.cancelOrder(orderId, reason)` in
  `client/src/services/reconciliationService.js` for a "Cancel order" button (PLACED only).
- **Student 4:** connect `services/escrowAuditHook.js` to your `recordAuditLog` (events `ORDER_CANCELLED`,
  `DELIVERY_OTP_REISSUED`). `/api/ops/reconciliation` and `/api/ops/orders/:id/retry-clearing` don't overlap
  your `/api/ops` paths, so both routers can be mounted on `/api/ops`.
- **Student 5:** `euReportsService` (same file) or `GET /api/reports/*`. The response shapes match yours.

## Week 5 deliverables
- `cancelOrder`, `reissueDeliveryOtp` (`orderWorkflowService.js`), `reconciliationService.js`,
  `escrowReportingService.js`, `escrowAuditHook.js`, `controllers/opsController.js`, `routes/opsRoutes.js`,
  `routes/reportRoutes.js`
- React: `/internal/reconciliation`, cancel + reissue actions, `reconciliationService` / `euReportsService`, `downloadCsv`
- Seed: a second beneficiary (Food Processing, Oromia) with an older cleared order
- Scripts: `create-demo-mismatches.js`; tests in `docs/student3-week5-tests.md`; Postman collection updated
