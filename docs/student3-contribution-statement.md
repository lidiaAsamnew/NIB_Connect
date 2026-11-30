# Individual Contribution Statement: Student 3

> **DRAFT. Review and edit before submitting.** It lists what is in the repository for the Student 3 module.
> Add how you worked with your team and any help or tools you used, as your course requires.

**Name:** Metaniya Shiferaw
**Role:** Escrow and Clearing Gateway Developer
**Branches:** `student3/metaniya-week1-escrow-domain` … `student3/metaniya-week6-final`

## What I was responsible for
The financial core of NIB-Connect: the voucher lifecycle, the order state machine, the OTP delivery handshake,
mock NIB ledger clearing, escrow reconciliation and the EU reporting queries.

## What I delivered
| Week | Delivered |
|---|---|
| 1 | Prisma escrow domain (Voucher, Order, OrderItem, DeliveryHandshake, EscrowTransaction) on MySQL, migration, seed data, OTP/money/reference utilities, clearing gateway skeleton, escrow monitor API, domain documentation |
| 2 | Voucher allocation and query APIs with role rules; transactional order creation (voucher commit, stock safety, Decimal money calculation); internal escrow tester page |
| 3 | Order state machine; dispatch with unique waybill codes; mark-arrived with a SHA-256-hashed, expiring OTP and mock SMS; lifecycle API; reusable timeline component and lifecycle page |
| 4 | Cryptographic handshake gateway (atomic clearing, replay and brute-force protection, audit of every attempt), idempotent mock NIB ledger, confirm-delivery, clearing receipt and escrow transaction APIs, clearing monitor page |
| 5 | Atomic cancellation with voucher release and stock restoration, ledger-failure rollback, operator OTP reissue, reconciliation with mismatch detection, blueprint-based EU reporting APIs, reconciliation page |
| 6 | End-to-end closed-loop test, race-condition and data-leak tests, unit tests, deployment hardening and rehearsal, final README, test plan and demo script |

## Working with the team
- **Student 1 (beneficiary UI):** reusable `ConfirmDeliveryForm`, `ClearingReceipt`, `OrderTimeline` and API services.
- **Student 2 (supplier module):** `dispatchOrder` / `markOrderArrived` service functions and the settlement view.
- **Student 4 (security):** one switch point for JWT login, plus security and audit hooks that already use their event types.
- **Student 5 (EU dashboard):** reporting APIs with the same field names and filters as their service.

## Test evidence
45 unit tests, a 36-check end-to-end closed-loop test, 199 API tests and a 45-request Postman collection, all
passing. See `docs/student3-final-test-plan.md`.
