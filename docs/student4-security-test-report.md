# Student 4 Week 6 security test report

## Scope and method

The Week 6 branch, based on the Week 4–5 integration branch, was tested locally
with `npm test` and reviewed for authentication, authorization, input handling,
audit/security-event logging, notification ownership, session expiry, and
deployment settings.
The API tests use an in-memory Prisma substitute; they do not prove behavior
against a deployed database or live infrastructure.

## Validation run

- `server/npm test`: 36 tests passed.
- `client/npm run lint`: passed.
- `client/npm run build`: passed.
- `npx prisma validate`: passed using a placeholder URL; no database
  connection or migration was attempted.
- Postman collection JSON parse, staged/unstaged `git diff --check`, and a
  scan of built assets for server-secret names/placeholders: passed.
- Local browser checks previously verified mocked expired-token 401 and
  deactivated-account 403 handling. They were not repeated after the Week 4–5
  merge; final integrated browser/demo evidence remains outstanding.

## Results

| # | Security case | Expected result | Result / evidence |
| --- | --- | --- | --- |
| 1 | Submit a SQL-like expression to operator user search | Treated as data; must not broaden results | PASS in `server/test/operations.test.js`; route uses Prisma filters. A real MySQL injection test was not run. |
| 2 | Render user-controlled notification and account text | Display as text, not executable markup | PASS by source review: UI renders values as React text and contains no `dangerouslySetInnerHTML`. Browser payload testing remains outstanding. |
| 3 | Use a JWT signed with a different secret | Protected endpoint returns 401 | PASS in `server/test/auth.test.js`. |
| 4 | Use an expired JWT | Protected endpoint returns 401; client clears the session, redirects to sign-in, and shows the required message | PASS: backend test plus local browser check with mocked 401 verified redirect, cleared session storage, and exact message. |
| 5 | Change the public registration role to a privileged role | Registration is rejected | PASS in `server/test/auth.test.js`. |
| 6 | Access an API using a deactivated account's existing token or attempt login | Protected API returns 403; login returns generic 401 | Backend PASS in `server/test/auth.test.js` and `server/test/operations.test.js`; local browser check with mocked 403 verified session clearing and the deactivation message. |
| 7 | Access operator APIs as startup, supplier, or EU officer | Request is denied | PASS across `server/test/operations.test.js` and `server/test/auth.test.js`. |
| 8 | Mark another user's notification as read | Request returns 404 without disclosing ownership | PASS in `server/test/operations.test.js`. |
| 9 | Allocate a voucher as startup or EU officer | Request returns 403 | PASS in `server/test/auth.test.js`. |
| 10 | Verify a supplier as EU officer | Request returns 403 | PASS in `server/test/operations.test.js`. |
| 11 | Spoof `X-Forwarded-For` without a trusted proxy configuration | Logged address remains the direct peer address | PASS in `server/test/auth.test.js`. |
| 12 | Trust a proxy address | Forwarded client IP is used only when its proxy CIDR is explicitly configured | PASS in `server/test/auth.test.js`. |
| 13 | Inspect tracked files for `.env` | Local environment file is ignored and not tracked | PASS: `server/.env` is ignored and not tracked. |
| 14 | Search application code for raw SQL and frontend HTML injection | No unsafe raw-query or HTML-injection API is present | PASS by source scan; Prisma filter use and React text rendering are used. |
| 15 | Search the built frontend bundle for server environment secrets | No JWT/database secret names or placeholders appear in public assets | PASS: production assets contain no `JWT_SECRET`, `DATABASE_URL`, `SHADOW_DATABASE_URL`, or placeholder secret string. |
| 16 | Brute-force or replay a delivery OTP | Rate-limited/locked and replay denied | PASS in `server/test/deliveryHandshake.test.js`: five failures lock the order; replay is rejected; OTP attempt audits exclude the code/hash. |
| 17 | Confirm another startup's order or clear without a valid provider result | Denied / no financial state change | PASS in `server/test/deliveryHandshake.test.js`: non-beneficiary denied; invalid provider results do not settle the order or voucher. |
| 18 | Confirm the demo clearing adapter fails closed in production | No mock clearing in production | PASS in `server/test/deliveryHandshake.test.js`; OTP issuance/delivery itself is not implemented. |
| 19 | Configure production CORS origin | Missing, HTTP, localhost origins rejected; exact HTTPS deployed origin accepted | PASS in `server/test/auth.test.js`; no live browser-origin test was run. |
| 20 | Check live production secrets, database migration, and deployment behavior | Production deployment is restricted and healthy | NOT RUN: no deployment environment or live URLs were supplied. |

## Audit-event coverage

The current branch writes `USER_REGISTERED`, `USER_LOGIN_SUCCESS`,
`USER_LOGIN_FAILED`, `SUPPLIER_VERIFIED`, `SUPPLIER_UNVERIFIED`,
`VOUCHER_ALLOCATED`, `VOUCHER_EXPIRED`, `USER_DEACTIVATED`, `USER_ACTIVATED`,
`OTP_ATTEMPT_FAILED`, `OTP_ATTEMPT_SUCCESS`, `ORDER_CLEARED`,
`DELIVERY_HANDSHAKE_SUCCEEDED`, and `SECURITY_EVENT_CREATED` audit actions.
Tests assert successful/failed OTP audit coverage and verify audit data does
not contain OTP values or hashes. Security events are also stored in the
separate `SecurityEvent` table.

Supplier product lifecycle and supplier order creation/dispatch/arrival
actions remain unavailable because their routes are not present in this
branch. They are blocked integration work, not passing RBAC cases.

## Security finding addressed

Request-based security events now record `req.ip`. Express trusts forwarded
addresses only for the explicit `TRUSTED_PROXY_CIDRS` allowlist; it does not
trust forwarded headers by default. Production deployments must configure the
actual proxy CIDRs and prevent direct untrusted access to the application.
Production also requires an explicit exact HTTPS `CLIENT_ORIGIN` and rejects
localhost origins. Production error responses remain generic, and production
logs omit raw error objects.

## Limitations

The automated API suite uses mocked database behavior, so it is not a
substitute for a deployed MySQL test. OTP issuance/delivery and a real
production clearing adapter remain outstanding. Supplier product/order
lifecycle APIs and full EU reporting require team integration. Live deployment
checks, final integrated browser checks, browser XSS payload tests, screenshots,
and a demo recording remain to be completed.
