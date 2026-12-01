# Student 4 Week 6 operator demo script

Target duration: 3–5 minutes. Use a local test database with non-production
accounts and sample records. Do not use real beneficiary or supplier data.

1. Introduce NIB-Connect's simulated operations and security control layer.
2. Sign in as a provisioned NIB system operator and open
   `/operator/dashboard`.
3. Show operator metrics and explain that dashboard/escrow views are
   read-only.
4. Open `/operator/suppliers`, verify a pending sample supplier, and show its
   audit record.
5. Sign out and show that a beneficiary can see active products from verified
   suppliers only.
6. Return as operator and show voucher/order monitoring, including the
   confirmed overdue-voucher expiry action.
7. Open `/operator/reconciliation`, show a balanced or flagged sample, and
   explain that reconciliation is read-only.
8. Open `/operator/audit-logs` and filter supplier verification, OTP failure,
   or order-clearing events.
9. Open `/operator/security-events` and explain the event filters and
   sensitive-metadata redaction.
10. Open `/operator/notifications` and show alert ownership, unread count, and
   mark-as-read behavior.
11. Explain server-side RBAC, session expiry, production origin validation,
    and security-event IP handling.

OTP verification, beneficiary authorization, lockout, replay prevention, and
their audit events are implemented and tested in the API suite. There is no
beneficiary-facing issuance/delivery UI or production clearing adapter yet;
show the focused API test results rather than claiming an end-to-end live
delivery flow. Use only disposable test data. Capture screenshots and record
the demo after the final team schema and API integration is stable.
