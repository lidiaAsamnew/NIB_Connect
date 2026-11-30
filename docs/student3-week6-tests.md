# Student 3: Week 6 API Test Report (curl)

Run on 30 Nov 2026 against a freshly seeded local MySQL database with
`server/scripts/curl-smoke-test.sh` (see the script header for how to run it), including the
optional ledger-failure section (`FAIL_B` = a second server with `MOCK_LEDGER_FAIL_RATE=1`) and the
deliberate-mismatch section (`DEMO_MISMATCH=1`).
All requests use the temporary `x-user-id` dev login. Weeks 1–5 are re-tested as regression. Summary and required scenarios: [student3-final-test-plan.md](student3-final-test-plan.md).

**Result: 199 passed, 0 failed.**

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
| PASS | - | receipt reference matches | value = `NIB-1796066095143-E7371CE3A1` |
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

## Week 5: cancellation

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | - | placed order for cancel test | value = `PLACED` |
| PASS | - | stock reduced by 3 | value = `95` |
| PASS | 400 | cancel without reason | A cancellation reason of 3 to 500 characters is required. |
| PASS | 403 | cancel by another startup | You do not have access to this order. |
| PASS | 403 | cancel by wrong supplier | You do not have access to this order. |
| PASS | 200 | cancel PLACED order (owner) | Order cancelled. Voucher released and stock restored. |
| PASS | - | cancel response status | value = `CANCELLED` |
| PASS | - | cancel response voucher | value = `ALLOCATED` |
| PASS | - | stock restored | value = `98` |
| PASS | 200 | voucher back to ALLOCATED | (data returned) |
| PASS | - | voucher status after cancel | value = `ALLOCATED` |
| PASS | 200 | cancelled order details | (data returned) |
| PASS | - | cancel reason stored | value = `Beneficiary changed order requirement.` |
| PASS | - | voucher unlinked, kept as releasedVoucherId | value = `null/87e0ff0d-6496-4dc1-af20-6403d7c9c719` |
| PASS | 409 | cancel again | Order is already cancelled. |
| PASS | 409 | dispatch cancelled order | Only orders with status PLACED can be dispatched. |
| PASS | 409 | confirm delivery on cancelled order | Order is not ready for delivery handshake. |
| PASS | 200 | lifecycle shows CANCELLED | (data returned) |
| PASS | - | timeline last step | value = `CANCELLED: Beneficiary changed order requirement.` |
| PASS | - | released voucher can be used again | value = `PLACED` |
| PASS | 200 | supplier cancels own PLACED order | Order cancelled. Voucher released and stock restored. |
| PASS | 200 | operator cancels PLACED order | Order cancelled. Voucher released and stock restored. |
| PASS | 200 | dispatch it | Order dispatched. |
| PASS | 409 | cancel dispatched order | Only orders with status PLACED can be cancelled. |
| PASS | 409 | cancel cleared order | Only orders with status PLACED can be cancelled. |
| PASS | 201 | allocate fresh voucher for cancel race | Voucher allocated successfully. |
| PASS | - | placed order for cancel race | value = `PLACED` |
| PASS | - | 3 simultaneous cancels: one 200, two 409 | value = `1/2` |
| PASS | - | stock restored exactly once | value = `97` |

## Week 5: operator retry-clearing (OTP reissue)

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 403 | retry-clearing as startup | You do not have permission to perform this action. |
| PASS | 429 | locked order still locked before retry | Too many failed OTP attempts. Contact NIB operations. |
| PASS | 200 | retry-clearing locked order (operator) | (data returned) |
| PASS | 400 | old OTP no longer valid | Invalid OTP. Please try again. |
| PASS | 200 | new mock OTP | DEVELOPMENT ONLY. Never available in production. |
| PASS | 200 | confirm with reissued OTP | Delivery handshake verified. Escrow cleared. |
| PASS | 200 | retry-clearing expired order (operator) | (data returned) |
| PASS | 200 | new mock OTP for expired order | DEVELOPMENT ONLY. Never available in production. |
| PASS | 200 | confirm expired order with new OTP | Delivery handshake verified. Escrow cleared. |
| PASS | 409 | retry-clearing cleared order | Order already settled. |
| PASS | - | already-settled message | value = `Order already settled.` |
| PASS | 409 | retry-clearing dispatched order | Only orders with status DELIVERED_PENDING_HANDSHAKE can be retried. |

## Week 5: reports (EU MEAL)

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | weekly allocation stream (operator) | (data returned) |
| PASS | - | weekly stream has 2 sectors | value = `Agriculture,Food Processing` |
| PASS | 403 | weekly stream as startup | You do not have permission to perform this action. |
| PASS | 403 | weekly stream as supplier | You do not have permission to perform this action. |
| PASS | 200 | order status summary | (data returned) |
| PASS | - | status summary lists 5 statuses | value = `5` |
| PASS | - | weekly gross == all orders gross (matches database) | value = `35000.00` |
| PASS | - | weekly cleared == cleared net (matches database) | value = `20700.00` |
| PASS | - | cancelled orders counted | value = `4` |
| PASS | 200 | sector summary | (data returned) |
| PASS | - | sector rows | value = `Agriculture,Food Processing` |
| PASS | - | sector cancelled count | value = `4` |
| PASS | 200 | sector summary excludeCancelled | (data returned) |
| PASS | - | excludeCancelled removes cancelled | value = `0` |
| PASS | 200 | region summary | (data returned) |
| PASS | - | region rows | value = `Addis Ababa,Oromia` |
| PASS | 200 | date filter in the future | (data returned) |
| PASS | - | future filter rows | value = `0` |
| PASS | 400 | bad startDate | Invalid startDate. Use YYYY-MM-DD. |
| PASS | 400 | startDate after endDate | startDate must be on or before endDate. |

## Week 5: reconciliation

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | reconciliation (operator) | (data returned) |
| PASS | - | books balanced | value = `true` |
| PASS | - | escrow debits == credits | value = `6` |
| PASS | - | escrow credit total == cleared net | value = `20700.00` |
| PASS | 403 | reconciliation as startup | You do not have permission to perform this action. |

## Week 6: race conditions

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 201 | allocate voucher for order race | Voucher allocated successfully. |
| PASS | - | 5 simultaneous orders on one voucher: one 201, rest 409 | value = `1/4` |
| PASS | 200 | orders using the race voucher | (data returned) |
| PASS | - | 4 simultaneous dispatch clicks: one 200, rest 409 | value = `1/3` |
| PASS | - | only one waybill issued | value = `1` |

## Week 6: EU compliance officer is read-only

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | EU: reports | (data returned) |
| PASS | 200 | EU: reconciliation | (data returned) |
| PASS | 200 | EU: all escrow transactions | (data returned) |
| PASS | 200 | EU: monitor summary | (data returned) |
| PASS | 200 | EU: list vouchers | (data returned) |
| PASS | 200 | EU: order lifecycle | (data returned) |
| PASS | 403 | EU cannot allocate vouchers | You do not have permission to perform this action. |
| PASS | 403 | EU cannot place orders | You do not have permission to perform this action. |
| PASS | 403 | EU cannot dispatch | You do not have permission to perform this action. |
| PASS | 403 | EU cannot confirm delivery | You do not have permission to perform this action. |
| PASS | 403 | EU cannot cancel | You do not have permission to perform this action. |
| PASS | 403 | EU cannot retry clearing | You do not have permission to perform this action. |
| PASS | 403 | EU cannot read dev mock OTP | You do not have permission to perform this action. |

## Week 6: no sensitive data in API responses

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | - | responses scanned with no OTP hash or full bank account (16 endpoints) | value = `0` |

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

## Week 5: reconciliation detects deliberate mismatches (DEMO_MISMATCH=1; re-seed afterwards)

| Result | Expected HTTP | Test | Response message |
|---|---|---|---|
| PASS | 200 | reconciliation after breaking the books | (data returned) |
| PASS | - | books not balanced | value = `false` |
| PASS | - | mismatch types found (ORDER_CLEARED_WITHOUT_ESCROW_CREDIT,ORDER_CLEARED_WITHOUT_ESCROW_DEBIT,ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT,VOUCHER_COMMITTED_WITHOUT_O |  |

## Extra checks

| Result | Check | Evidence |
|---|---|---|
| PASS | Postman collection (45 requests, run in order) | 45 passed, 0 failed |
| PASS | Migration `week5_cancellation_and_otp_reissue` | applies cleanly; `prisma migrate status`: up to date |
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

## Week 5 acceptance criteria

| Criterion | Test(s) |
|---|---|
| Order cancellation restores voucher and stock atomically | `cancel PLACED order`, `voucher status after cancel (ALLOCATED)`, `stock restored`, `3 simultaneous cancels` + `stock restored exactly once` |
| Cancelled orders cannot be dispatched | `dispatch cancelled order -> 409` |
| Failed ledger clearing rolls back safely | ledger-failure section: order/voucher rolled back, 0 escrow rows, attempt logged |
| Reconciliation endpoint detects mismatches | `books balanced (true)` on clean data; `mismatch types found` after `create-demo-mismatches.js` |
| Reporting query matches blueprint SQL logic | `weekly gross == all orders gross`, `weekly cleared == cleared net` |
| Sector/region summaries work | `sector rows`, `region rows`, `excludeCancelled removes cancelled` |
| Internal reconciliation page displays data | `/internal/reconciliation` builds; all its APIs tested above |
| Duplicate settlement is prevented | `retry-clearing cleared order -> 409`, Week 4 race test |
| Documentation and Postman are updated | `docs/student3-escrow-domain.md` Week 5, Postman 45/45 |

## Week 4 acceptance criteria (regression)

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

