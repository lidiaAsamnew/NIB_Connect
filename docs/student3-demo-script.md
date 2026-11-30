# Student 3: Final Demo Script (3–5 minutes)

**Before the demo:** in `server/`, run `npx tsx prisma/seed.js`, then `npm run dev`, and in `client/` run
`npm run dev`. Open these tabs in advance: `/internal/escrow-tester`, `/internal/order-lifecycle`,
`/internal/clearing-monitor`, `/internal/reconciliation`. A terminal is ready in `server/`.

**Fallback:** if anything goes wrong live, run `npm run test:e2e` in the terminal. It runs the whole loop and
prints every step with ✔.

---

### 1. Introduce the Escrow and Clearing Gateway (≈20 s)
> "I built the financial core of NIB-Connect. Women-owned startups get digital vouchers instead of cash. The
> money can only move one way: from the voucher to an order, and to the supplier **only after the beneficiary
> confirms delivery with a one-time code**."

### 2. Show the database models (≈20 s)
Open `server/prisma/schema.prisma`, scroll to `Voucher`, `Order`, `OrderItem`, `DeliveryHandshake`, `EscrowTransaction`.
> "Voucher holds the credit, Order and OrderItem the purchase, DeliveryHandshake audits every OTP attempt, and
> EscrowTransaction is a double-entry ledger: a debit from the voucher and a credit to the supplier."

### 3. Allocate a voucher as operator (≈20 s)
`/internal/escrow-tester` → *Allocate voucher* (50,000 ETB) → status **ALLOCATED**.

### 4. Place an order as the startup (≈20 s)
Same page → pick the voucher, 2 × Cement + 4 × Steel → *Place order* → order **PLACED**.
> "Gross 4,000, the supplier's 10% discount is 400, net 3,600. Stock was reduced in the same transaction."

### 5. Show the voucher committed (≈10 s)
The voucher now shows **COMMITTED_TO_ORDER**.
> "It's locked to this order and can't be spent twice."

### 6. Dispatch and mark arrived (≈30 s)
`/internal/order-lifecycle` → pick the order, *Test as* Melat (supplier) → **Dispatch** (waybill `WB-…`) →
**Mark arrived**. The timeline shows each step.
> "Try dispatching again: it's blocked. The state machine only allows the blueprint's order."

### 7. Show OTP hash and expiry (≈20 s)
The timeline shows *OTP expires at … (Active)*. Point at the server console line `Mock SMS to +2519…`.
> "Only a SHA-256 hash of the OTP is stored in MySQL, with a 10-minute expiry. The plain OTP exists only in the
> SMS. In production it is never printed."

### 8. Submit the correct OTP (≈30 s)
`/internal/clearing-monitor` → the order is under *Awaiting handshake* → *Confirm…* → type a wrong code first →
**"Invalid OTP. Please try again."** → *Show mock OTP* (dev only) → enter it → **Confirm delivery**.

### 9. Order cleared, voucher settled (≈10 s)
The success message plus the receipt: **VERIFIED_AND_CLEARED**, voucher **REDEEMED_AND_SETTLED**.

### 10. Escrow transactions and the NIB reference (≈20 s)
The receipt shows the `NIB-…` reference and the supplier account masked as `****6789`. *Recent escrow
transactions* shows one **DEBIT** and one **CREDIT** of 3,600.

### 11. Reconciliation and reporting (≈30 s)
`/internal/reconciliation` → **Balanced ✔**, escrow credit total = cleared net. Scroll to the *Weekly allocation
stream* (blueprint SQL) and the sector/region summaries → *Download CSV*.
> "These numbers come straight from the database. This is what the EU compliance dashboard uses."

### 12. How fund diversion and double settlement are prevented (≈30 s)
> "Four things. One: the supplier can only be paid inside the same database transaction that verifies the OTP.
> If anything fails, for example the bank, everything rolls back. Two: every status change is conditional, so
> two people clicking at the same time can't both succeed. We tested five simultaneous OTP submissions and the
> supplier was paid once. Three: escrow references are unique and the bank call is idempotent. Four: the
> reconciliation report flags any record that doesn't add up."

---

### Likely viva question
**"How does your system prevent a supplier from being paid before the beneficiary confirms delivery?"**
> "The order stays in DELIVERED_PENDING_HANDSHAKE until the beneficiary submits the correct OTP. The OTP is
> verified against its SHA-256 hash inside a Prisma transaction. Only after that does the system move the order
> to VERIFIED_AND_CLEARED, the voucher to REDEEMED_AND_SETTLED, create the escrow transactions and call the mock
> NIB ledger. If any step fails, the transaction rolls back, so the supplier cannot be paid early or twice."
