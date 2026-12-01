# Student 4 individual contribution statement

I am Loza Yonas, responsible for NIB operations and the platform security
foundation. This Week 6 branch carries forward the Week 4 delivery security
and Week 5 operator administration/reconciliation work, then adds independent
security hardening, role-based test evidence, deployment notes,
audit/security-event documentation, and an operator demo script.

Week 6 work on this branch:

- Added source-IP capture for authentication, login, rate-limit, and
  authorization security events, with proxy trust limited to configured
  `TRUSTED_PROXY_CIDRS`.
- Added `SECURITY_EVENT_CREATED` audit entries and aligned new login-failure
  audit actions with `USER_LOGIN_FAILED`.
- Added `OTP_ATTEMPT_FAILED`, `OTP_ATTEMPT_SUCCESS`, and `ORDER_CLEARED`
  audit actions without recording OTP values or hashes.
- Required an explicit HTTPS, non-local frontend origin in production.
- Added frontend handling for expired and deactivated sessions.
- Expanded automated RBAC/security tests and documented their results.
- Added the Week 6 RBAC matrix, security test report, final README module
  section, and operator demo script.

Still requiring team integration or shared environment access: OTP
issuance/delivery, a production clearing adapter, supplier product and order
lifecycle APIs, full EU reporting, live deployment/database checks, final
screenshots, and a recorded demo. Student 3's latest branch uses a different
server/schema layout, so shared routes and migrations need deliberate
reconciliation before merge; it should not be merged wholesale.
