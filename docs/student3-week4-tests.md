# Student 3: Week 4 Test Report (curl)

Run on 30 Nov 2026 against a freshly seeded local MySQL database with
`server/scripts/curl-smoke-test.sh` (see the script header for how to run it), including the
optional ledger-failure section (`FAIL_B` = a second server with `MOCK_LEDGER_FAIL_RATE=1`).
All requests use the temporary `x-user-id` dev login. Weeks 1–3 are re-tested as regression.

**Result: 111 passed, 0 failed.**

## Week 1

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | health | OK |
| PASS | 200 | escrow monitor summary (operator) | (data returned) |
| PASS | 401 | escrow monitor summary no login | Not authenticated. Send the x-user-id header (temporary dev login). |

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

## Week 4: delivery handshake

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 400 | confirm: missing otp | otp is required. |
| PASS | 403 | confirm as supplier | You do not have permission to perform this action. |
| PASS | 409 | confirm on PLACED order | Order is not ready for delivery handshake. |
| PASS | 400 | confirm: wrong OTP | Invalid OTP. Please try again. |
| PASS | 400 | confirm: non-numeric OTP | OTP must be exactly 6 digits. |
| PASS | 200 | lifecycle shows failed attempts | (data returned) |
| PASS | - | failed attempts recorded | value = `2` |
| PASS | 400 | confirm: expired OTP | OTP expired. |
| PASS | - | expired message | value = `OTP expired.` |
| PASS | 200 | expired order still pending | (data returned) |
| PASS | - | expired order status | value = `DELIVERED_PENDING_HANDSHAKE` |
| PASS | 409 | receipt before clearing | Order has not been cleared yet (status: DELIVERED_PENDING_HANDSHAKE). |
| PASS | 200 | dev mock OTP for new order | DEVELOPMENT ONLY. Never available in production. |
| PASS | 200 | confirm: correct OTP | Delivery handshake verified. Escrow cleared. |
| PASS | - | response status | value = `VERIFIED_AND_CLEARED` |
| PASS | - | response voucherStatus | value = `REDEEMED_AND_SETTLED` |
| PASS | - | NIB reference returned | value = `NIB-` |
| PASS | 409 | replay same OTP | Order has already been verified and cleared. |
| PASS | - | replay message | value = `Order has already been verified and cleared.` |
| PASS | 404 | mock OTP forgotten after use |  |
| PASS | 200 | order now VERIFIED_AND_CLEARED | (data returned) |
| PASS | - | order status | value = `VERIFIED_AND_CLEARED` |
| PASS | 200 | voucher now REDEEMED_AND_SETTLED | (data returned) |
| PASS | - | voucher status | value = `REDEEMED_AND_SETTLED` |

## Week 4: receipt and escrow transactions

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | clearing receipt (startup owner) | (data returned) |
| PASS | - | receipt reference matches | value = `NIB-1796062771321-E68C0F9F9D` |
| PASS | - | bank account masked | value = `****` |
| PASS | 200 | clearing receipt (supplier) | (data returned) |
| PASS | 403 | clearing receipt wrong supplier | You do not have access to this order. |
| PASS | 200 | escrow txns for order (operator) | (data returned) |
| PASS | - | operator sees DEBIT+CREDIT | value = `CREDIT,DEBIT` |
| PASS | - | amounts equal net | value = `1` |
| PASS | 200 | escrow txns for order (supplier) | (data returned) |
| PASS | - | supplier sees only CREDIT, no voucherId | value = `CREDIT` |
| PASS | 200 | escrow txns for order (startup) | (data returned) |
| PASS | - | startup sees only DEBIT | value = `DEBIT` |
| PASS | 403 | escrow txns for order wrong supplier | You do not have access to this order. |
| PASS | 200 | escrow txns list (operator) | (data returned) |
| PASS | 200 | escrow txns list (supplier, own credits) | (data returned) |
| PASS | - | supplier list only CREDIT | value = `CREDIT` |
| PASS | 400 | escrow txns bad direction | direction must be DEBIT or CREDIT. |
| PASS | 200 | clearing overview (operator) | (data returned) |
| PASS | 403 | clearing overview as startup | You do not have permission to perform this action. |

## Week 4: brute-force lockout (seeded pending order, real OTP 123456)

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 400 | wrong guess 1 | Invalid OTP. Please try again. |
| PASS | 400 | wrong guess 2 | Invalid OTP. Please try again. |
| PASS | 400 | wrong guess 3 | Invalid OTP. Please try again. |
| PASS | 400 | wrong guess 4 | Invalid OTP. Please try again. |
| PASS | 400 | wrong guess 5 | Invalid OTP. Please try again. |
| PASS | 429 | correct OTP after 5 wrong guesses | Too many failed OTP attempts. Contact NIB operations. |
| PASS | 200 | locked order still pending | (data returned) |
| PASS | - | locked order status | value = `DELIVERED_PENDING_HANDSHAKE` |

## Week 4: race - 5 simultaneous correct OTP submissions

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | race: dispatch placed order | Order dispatched. |
| PASS | 200 | race: mark arrived | Order marked as arrived. OTP sent to the beneficiary. |
| PASS | 200 | race: dev mock OTP | DEVELOPMENT ONLY. Never available in production. |
| PASS | - | exactly one 200, rest 409 | value = `1/4` |
| PASS | 200 | race: escrow rows for order | (data returned) |
| PASS | - | race: exactly one DEBIT and one CREDIT | value = `CREDIT,DEBIT` |

## Week 4: ledger failure rolls back (server at FAIL_B has MOCK_LEDGER_FAIL_RATE=1)

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | dev mock OTP | DEVELOPMENT ONLY. Never available in production. |
| PASS | 502 | confirm with correct OTP, ledger down | Ledger transfer failed. Please try again. |
| PASS | - | ledger failure message | value = `Ledger transfer failed. Please try again.` |
| PASS | 200 | order rolled back to pending | (data returned) |
| PASS | - | order status after rollback | value = `DELIVERED_PENDING_HANDSHAKE` |
| PASS | 200 | voucher rolled back | (data returned) |
| PASS | - | voucher status after rollback | value = `COMMITTED_TO_ORDER` |
| PASS | 200 | no escrow rows after rollback | (data returned) |
| PASS | - | escrow rows after rollback | value = `0` |
| PASS | 200 | failed ledger attempt still logged | (data returned) |
| PASS | - | ledger failure in audit | value = `Ledger transfer failed. Please try again.` |
| PASS | 200 | retry with ledger up | Delivery handshake verified. Escrow cleared. |

## Extra checks

| Result | Check | Evidence |
|---|---|---|
| PASS | Database: every `DeliveryHandshake.otpHash` and `Order.otpSecureHash` | all 64-char SHA-256 hex, no plain OTP stored |
| PASS | Database: orders with more than one CREDIT | 0 (no double settlement) |
| PASS | Database: failed attempts survive rollback | 16 failed + 3 successful `DeliveryHandshake` rows, all with IP |
| PASS | Security hook fires | `OTP_BRUTE_FORCE_SUSPECTED` on lockout, `SUSPICIOUS_OTP_ATTEMPT` on replay (server log) |
| PASS | `ClearingReceipt`, `EscrowTransactionsTable`, `ConfirmDeliveryForm` render real API data | account shown as `****6789`, DEBIT + CREDIT rows |
| PASS | (Week 3) `NODE_ENV=production`: `GET /api/dev/orders/:id/mock-otp` | HTTP 404 `Not found.` |
| PASS | `NODE_ENV=production`: `GET /api/dev/tester-data` | HTTP 404 `Not found.` |
| PASS | `NODE_ENV=production`: dev `x-user-id` login | HTTP 503 `Temporary dev login is disabled in production.` |
| PASS | OTP stored as hash only | `otpSecureHash` is 64 hex chars (SHA-256); there is no plain-OTP column |
| PASS | OTP expiry | `otpExpiresAt - arrivedAt` = 10 minutes (default `OTP_EXPIRY_MINUTES`) |
| PASS | Lifecycle never leaks the hash | response does not contain `otpSecureHash` |
| PASS | Out-of-stock order rolls back | voucher stays `ALLOCATED`, stock unchanged |
| PASS | `OrderTimeline` renders real API data | `PLACED → DISPATCHED_IN_TRANSIT (Waybill …) → DELIVERED_PENDING_HANDSHAKE (OTP expires at …, Active)` |
| PASS | Client lint + production build | `eslint` clean on the new files, `vite build` succeeds |

## Week 4 acceptance criteria

| Criterion | Test(s) |
|---|---|
| Correct OTP clears order | `confirm: correct OTP -> 200 cleared` |
| Wrong OTP fails | `confirm: wrong OTP -> 400` |
| Expired OTP fails | `confirm: expired OTP -> 400`, order stays pending |
| Already cleared order cannot be cleared again | `replay same OTP -> 409` |
| Order becomes VERIFIED_AND_CLEARED | `order status (VERIFIED_AND_CLEARED)` |
| Voucher becomes REDEEMED_AND_SETTLED | `voucher status (REDEEMED_AND_SETTLED)` |
| Escrow transaction is created | `operator sees DEBIT+CREDIT` |
| Mock NIB ledger reference is returned | `NIB reference returned`, `receipt reference matches` |
| All updates happen atomically | ledger-failure section: order/voucher rolled back, 0 escrow rows |
| Failed attempts are recorded | `failed attempts recorded (2)`, `ledger failure in audit` |
| Internal clearing monitor works | `/internal/clearing-monitor` builds; its APIs tested above |
| No plain OTP is stored in database | database check above |

