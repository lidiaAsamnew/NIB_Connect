// MOCK NIB Bank ledger. No real bank is contacted.
//
// Simulates NIB's core-banking "clearing" call that moves money from escrow to the
// supplier's account. It is IDEMPOTENT per referenceToken (the order id): asking to
// clear the same order twice returns the SAME nibReferenceId instead of paying again,
// like a real bank API with an idempotency key. Together with the unique
// EscrowTransaction.reference column this makes double settlement impossible.
//
// MOCK_LEDGER_FAIL_RATE (0..1, default 0) makes a fraction of NEW clearings fail,
// to test rollback. Keep it 0 for demos.
import crypto from "crypto";

const cleared = new Map(); // referenceToken -> successful response (in memory, like the bank's own records)

function failRate() {
  const rate = Number(process.env.MOCK_LEDGER_FAIL_RATE || 0);
  return Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : 0;
}

/**
 * @param {{ destinationAccount: string, clearingValueETB: string|number|object, referenceToken: string }} input
 * @returns {Promise<{ success: true, nibReferenceId: string, destinationAccount: string, clearingValueETB: string, clearedAt: Date }
 *                 | { success: false, message: string }>}
 */
export async function executeNibLedgerClearing({ destinationAccount, clearingValueETB, referenceToken }) {
  if (!destinationAccount || !referenceToken) {
    return { success: false, message: "Mock NIB ledger: missing destination account or reference." };
  }
  const amount = Number(clearingValueETB?.toString());
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: "Mock NIB ledger: clearing amount must be greater than zero." };
  }

  const previous = cleared.get(referenceToken);
  if (previous) return { ...previous, idempotentReplay: true };

  if (Math.random() < failRate()) {
    return { success: false, message: "Mock NIB ledger transfer failed." };
  }

  const nibReferenceId =
    "NIB-" + Date.now() + "-" + referenceToken.replace(/-/g, "").slice(0, 6).toUpperCase() +
    crypto.randomBytes(2).toString("hex").toUpperCase();

  const response = {
    success: true,
    nibReferenceId,
    destinationAccount,
    clearingValueETB: amount.toFixed(2),
    clearedAt: new Date(),
  };
  cleared.set(referenceToken, response);
  return response;
}

// "1000123456789" -> "****6789". Bank account numbers are never sent to the frontend in full.
export function maskAccountNumber(accountNumber) {
  if (!accountNumber) return null;
  const s = String(accountNumber);
  return "****" + s.slice(-4);
}
