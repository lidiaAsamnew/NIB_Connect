# Student 3: Week 3 Test Report (curl)

Run on 30 Nov 2026 against a freshly seeded local MySQL database with
`server/scripts/curl-smoke-test.sh` (see the script header for how to run it).
All requests use the temporary `x-user-id` dev login.

**Result: 41 passed, 0 failed.**

## Week 1

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | health | OK |
| PASS | 200 | escrow monitor summary | (data returned) |

## Week 2: vouchers

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 201 | allocate voucher (operator) | Voucher allocated successfully. |
| PASS | 403 | allocate voucher as startup | You do not have permission to perform this action. |
| PASS | 401 | allocate voucher no login | Not authenticated. Send the x-user-id header (temporary dev login). |
| PASS | 400 | allocate voucher amount 0 | amount must be greater than zero. |
| PASS | 200 | list vouchers (operator) | (data returned) |
| PASS | 200 | my vouchers (startup) | (data returned) |
| PASS | 200 | voucher by id (startup owner) | (data returned) |
| PASS | 403 | voucher by id as supplier | You do not have permission to perform this action. |

## Week 2: orders

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 400 | place order: insufficient voucher | Voucher balance is insufficient for this order. |
| PASS | 409 | place order: out of stock | Insufficient stock for "Cement 50kg". |
| PASS | 200 | big voucher still ALLOCATED after rollback | (data returned) |
| PASS | - | rollback kept voucher ALLOCATED |  |
| PASS | 201 | place order (valid) | Order placed successfully. |
| PASS | 409 | reuse committed voucher | Voucher is not available. Only ALLOCATED vouchers can be used. |
| PASS | 200 | voucher now COMMITTED_TO_ORDER | (data returned) |
| PASS | 200 | get order (startup owner) | (data returned) |
| PASS | 403 | get order as other supplier | You do not have access to this order. |
| PASS | 400 | malformed JSON | Request body is not valid JSON. |

## Week 3: workflow

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 403 | dispatch by wrong supplier | This order does not belong to your supplier account. |
| PASS | 403 | dispatch by startup | You do not have permission to perform this action. |
| PASS | 409 | mark arrived while PLACED |  |
| PASS | 200 | dispatch new order | Order dispatched. |
| PASS | 409 | dispatch again (not PLACED) | Only orders with status PLACED can be dispatched. |
| PASS | 200 | mark arrived | Order marked as arrived. OTP sent to the beneficiary. |
| PASS | 409 | mark arrived again (OTP only once) |  |
| PASS | 409 | dispatch cleared order | Only orders with status PLACED can be dispatched. |
| PASS | 200 | mark arrived on seeded dispatched order | Order marked as arrived. OTP sent to the beneficiary. |
| PASS | 404 | dispatch unknown order | Order not found. |

## Week 3: lifecycle

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | lifecycle (startup owner) | (data returned) |
| PASS | - | lifecycle does not contain otpSecureHash |  |
| PASS | 200 | lifecycle (supplier) | (data returned) |
| PASS | 200 | lifecycle (operator) | (data returned) |
| PASS | 403 | lifecycle as wrong supplier | You do not have access to this order. |
| PASS | 404 | lifecycle unknown order | Order not found. |
| PASS | 200 | lifecycle cleared order | (data returned) |

## Week 3: dev mock OTP

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | mock otp (operator) | DEVELOPMENT ONLY. Never available in production. |
| PASS | 403 | mock otp as startup | You do not have permission to perform this action. |
| PASS | 404 | mock otp unknown |  |
| PASS | 200 | dev tester data | (data returned) |
| PASS | 404 | unknown route | Route not found: GET /api/nope |

## Extra checks

| Result | Check | Evidence |
|---|---|---|
| PASS | `NODE_ENV=production`: `GET /api/dev/orders/:id/mock-otp` | HTTP 404 `Not found.` |
| PASS | `NODE_ENV=production`: `GET /api/dev/tester-data` | HTTP 404 `Not found.` |
| PASS | `NODE_ENV=production`: dev `x-user-id` login | HTTP 503 `Temporary dev login is disabled in production.` |
| PASS | OTP stored as hash only | `otpSecureHash` is 64 hex chars (SHA-256); there is no plain-OTP column |
| PASS | OTP expiry | `otpExpiresAt - arrivedAt` = 10 minutes (default `OTP_EXPIRY_MINUTES`) |
| PASS | Lifecycle never leaks the hash | response does not contain `otpSecureHash` |
| PASS | Out-of-stock order rolls back | voucher stays `ALLOCATED`, stock unchanged |
| PASS | `OrderTimeline` renders real API data | `PLACED → DISPATCHED_IN_TRANSIT (Waybill …) → DELIVERED_PENDING_HANDSHAKE (OTP expires at …, Active)` |
| PASS | Client lint + production build | `eslint` clean on the new files, `vite build` succeeds |

## Spec checklist (Week 3, task 8)

- Dispatching an order not in `PLACED` → 409 (`dispatch again`, `dispatch cleared order`)
- Marking arrived an order not in `DISPATCHED_IN_TRANSIT` → 409 (`mark arrived while PLACED`)
- Accessing an order from the wrong supplier → 403 (`dispatch by wrong supplier`, `lifecycle as wrong supplier`)
- OTP generated only once per arrival → 409 on the second mark-arrived

