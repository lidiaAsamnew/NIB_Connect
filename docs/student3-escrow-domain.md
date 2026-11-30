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
