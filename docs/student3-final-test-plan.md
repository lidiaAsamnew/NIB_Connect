# Student 3: Final Test Plan and Results (Week 6)

All tests were run on 30 Nov 2026 against a freshly seeded local MySQL 8 database.

| Test layer | Command | Result |
|---|---|---|
| Unit tests (money, OTP, state machine, waybill, ledger, timeline) | `npm run test:escrow` | **45 passed, 0 failed** |
| End-to-end closed loop (8 steps, operator → startup → supplier → EU → operator) | `npm run test:e2e` | **36 checks passed, 0 failed** |
| API smoke tests Weeks 1–6 (incl. ledger failure + deliberate mismatches) | `scripts/curl-smoke-test.sh` | **199 passed, 0 failed** |
| Postman collection run in order | `server/postman/NIB-Connect-Student3.postman_collection.json` | **45 passed, 0 failed** |
| Deployment rehearsal on an empty database, `NODE_ENV=production` | see below | **passed** |

Full API results: [student3-week6-tests.md](student3-week6-tests.md).

## Required test scenarios (assignment, Week 6 task 4)

| # | Test case | Expected | Result | Evidence (test names) |
|---|---|---|---|---|
| 1 | Allocate voucher with valid operator | Voucher created as `ALLOCATED` | PASS | `allocate voucher (operator)`, e2e step 1 |
| 2 | Non-operator tries to allocate voucher | 403 Forbidden | PASS | `allocate voucher as startup -> 403`, `EU cannot allocate vouchers -> 403` |
| 3 | Startup places order with valid voucher | Order `PLACED`, voucher `COMMITTED_TO_ORDER` | PASS | `place order (valid)`, `voucher now COMMITTED_TO_ORDER`, e2e step 2 |
| 4 | Startup uses already committed voucher | Error | PASS | `reuse committed voucher -> 409`; 5 simultaneous orders on one voucher → one 201, four 409 |
| 5 | Startup uses insufficient voucher | Error | PASS | `place order: insufficient voucher -> 400` |
| 6 | Order created with out-of-stock product | Error, stock unchanged | PASS | `place order: out of stock -> 409`, `rollback kept voucher ALLOCATED`, stock unchanged |
| 7 | Dispatch invalid status order | Error | PASS | `dispatch again -> 409`, `dispatch cleared order -> 409`, `dispatch cancelled order -> 409` |
| 8 | Mark arrived invalid status order | Error | PASS | `mark arrived while PLACED -> 409`, `mark arrived again -> 409` |
| 9 | Confirm delivery with wrong OTP | Failed handshake recorded | PASS | `confirm: wrong OTP -> 400`, `failed attempts recorded (2)` |
| 10 | Confirm delivery with expired OTP | Error | PASS | `confirm: expired OTP -> 400` (`OTP expired.`), order stays pending |
| 11 | Confirm delivery with correct OTP | Order cleared, voucher settled, escrow created | PASS | `confirm: correct OTP -> 200 cleared`, `operator sees DEBIT+CREDIT`, e2e step 5 |
| 12 | Confirm delivery again after cleared | Replay blocked | PASS | `replay same OTP -> 409` (`Order has already been verified and cleared.`) |
| 13 | Cancel PLACED order | Voucher restored, stock restored | PASS | `cancel PLACED order (owner)`, `voucher status after cancel (ALLOCATED)`, `stock restored` |
| 14 | Cancel dispatched order | Blocked (policy: PLACED only) | PASS | `cancel dispatched order -> 409` |
| 15 | Duplicate settlement attempt | Prevented | PASS | 5 simultaneous correct OTPs → one 200, four 409, one DEBIT + one CREDIT; `retry-clearing cleared order -> 409`; database: 0 orders with more than one CREDIT |
| 16 | Reporting query returns weekly sector data | Matches database | PASS | `weekly gross == all orders gross`, `weekly cleared == cleared net` |

## Race conditions (Week 6 task 3)

| Scenario | Result |
|---|---|
| Two (five) OTP submissions at the same time | exactly one succeeds, supplier credited once |
| Two (five) order creations using the same voucher | exactly one order created |
| Two (four) dispatch clicks for the same order | one succeeds, one waybill issued |
| Two (three) cancellation requests for the same order | one succeeds, stock restored once |

All protected by conditional updates (`updateMany … where status = <expected>`) inside Prisma transactions,
plus unique database constraints (`Order.voucherId`, `Order.waybillCode`, `EscrowTransaction.reference`).

## Transaction safety checklist (Week 6 task 2)

| Rule | How it is enforced | Tested |
|---|---|---|
| No partial voucher update | voucher changes only inside the order / handshake / cancel transactions | rollback tests |
| No partial stock deduction | all stock changes in the order transaction; rolled back on any error | out-of-stock test |
| No negative stock | `updateMany where stockQuantity >= quantity` | out-of-stock test |
| No duplicate escrow credit | status guard + existing-CREDIT check + unique reference + idempotent ledger | race + replay tests |
| No clearing without verification | clearing only after the hash matches, in the same transaction | wrong / expired OTP tests |
| No settlement before `DELIVERED_PENDING_HANDSHAKE` | status check + conditional update | `confirm on PLACED order -> 409` |
| No OTP reuse after clearing | cleared orders reject every OTP | replay test |
| No voucher committed without order | voucher commit and order creation in one transaction | reconciliation `balanced: true` |
| No order cleared without voucher settled | order and voucher updated together; orders without a voucher are refused | reconciliation |
| Ledger failure leaves nothing behind | full rollback, attempt still audited | ledger-failure section |

## Security checks (Week 6 task 5)

| Check | Result |
|---|---|
| Plain OTP never stored | every `Order.otpSecureHash` and `DeliveryHandshake.otpHash` is a 64-char SHA-256 hash |
| OTP hash never returned by APIs | 16 endpoints scanned, 0 responses contain an OTP hash |
| Full bank account never returned | same scan: 0 responses contain a full account number; receipts show `****6789` |
| Dev mock OTP endpoint disabled in production | `NODE_ENV=production` → 404 |
| No OTP printed in production logs | production log contains no OTP |
| Secrets not committed | `server/.env` git-ignored; secret scan of changed files: clean |
| Internal errors not leaked | 500 responses say only "Internal server error." |
| Oversized request bodies rejected | 413 (limit 10 KB) |
| EU officer is read-only | 7 write actions tried, all 403 |

## Deployment rehearsal (Week 6 task 6)
On a new, empty database (`nib_connect_deploy_check`, deleted afterwards):

| Step | Result |
|---|---|
| `npx prisma migrate deploy` | both migrations applied |
| `npx prisma db seed` with `NODE_ENV=production` | refused (protects live data) |
| seed with `ALLOW_SEED_RESET=true` | seeded |
| `GET /api/health` in production | `200 {"database":"up"}` |
| `/api/dev/*` in production | 404 |
| dev `x-user-id` login in production | 503 (Student 4's JWT required) |
