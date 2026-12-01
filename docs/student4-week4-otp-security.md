# Week 4 OTP handshake security

## Confirmation API

`POST /api/orders/:id/confirm-delivery` accepts:

```json
{ "otp": "482915" }
```

The request must use a valid bearer token for the startup owner associated
with the order. Suppliers and operators cannot confirm delivery. A successful
confirmation consumes the OTP, marks the order cleared, settles the committed
voucher, writes the escrow transactions, and records an audit entry in one
database transaction. A cleared order cannot be replayed.

The delivery workflow must set `Order.otpSecureHash` to the SHA-256 digest of
the OTP and set `Order.otpExpiresAt` before confirmation. This branch does not
issue, transmit, log, or return plaintext OTPs. Handshake attempts retain only
the SHA-256 hash of the submitted value. No mock OTP retrieval endpoint is
present; any test-delivery mechanism integrated later must be disabled in
production.

## Abuse controls

- Five wrong OTPs for an order within ten minutes trigger a ten-minute lockout.
- An order is limited to five confirmation attempts per ten minutes.
- A user is limited to 20 requests per hour and an IP address to 50 per hour.
- The database-backed attempt checks use serializable transactions and retry
  transaction conflicts. The HTTP limiter also covers unknown order IDs; its
  default in-memory store is per server process, so multi-instance production
  deployments should use a shared rate-limit store.
- Failed codes, replay attempts, ownership mismatches, and rate-limit events
  are recorded without retaining plaintext OTPs.

The built-in clearing adapter is a local demo only and fails closed in
production. Production must inject a real clearing adapter to `createApp`.
That adapter must be idempotent by order ID because it is called inside the
database transaction and may be retried after a transaction conflict.
Production API errors return a generic response and do not log raw exception
details.

## Setup and validation

Apply the additive Week 4 migration and regenerate Prisma Client:

```sh
cd server
npx prisma migrate deploy
npm run db:generate
npm test
```

The Postman collection includes a confirmation request using
`beneficiaryToken`, `orderId`, and `deliveryOtp`. Set these from a local test
database and the delivery workflow; do not commit real tokens or OTPs.

Live database/deployment validation and screenshots of a successful
beneficiary confirmation, a denied supplier request, and the operator
security-events page remain submission evidence to capture during integration.
