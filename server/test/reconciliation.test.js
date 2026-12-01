const assert = require("node:assert/strict");
const { test } = require("node:test");
const { runReconciliation } = require("../src/services/reconciliationService");

function createPrisma({
  voucherGroups = [],
  orderGroups = [],
  escrowGroups = [],
  vouchers = [],
  openOrders = [],
  clearedOrders = [],
  creditsOnUnclearedOrders = [],
  creditCounts = [],
  staleHandshakeOrders = [],
} = {}) {
  return {
    voucher: {
      groupBy: async () => voucherGroups,
      findMany: async () => vouchers,
    },
    order: {
      groupBy: async () => orderGroups,
      findMany: async ({ where }) => {
        if (where.status === "VERIFIED_AND_CLEARED") return clearedOrders;
        if (where.status === "DELIVERED_PENDING_HANDSHAKE") return staleHandshakeOrders;
        return openOrders;
      },
    },
    escrowTransaction: {
      groupBy: async ({ by }) => (by[0] === "orderId" ? creditCounts : escrowGroups),
      findMany: async () => creditsOnUnclearedOrders,
    },
  };
}

test("reconciliation reports balanced totals without changing financial records", async () => {
  const now = new Date("2026-12-01T10:00:00.000Z");
  const result = await runReconciliation(createPrisma({
    voucherGroups: [
      { status: "COMMITTED_TO_ORDER", _count: { _all: 1 }, _sum: { amount: "100.00" } },
      { status: "REDEEMED_AND_SETTLED", _count: { _all: 1 }, _sum: { amount: "80.00" } },
    ],
    orderGroups: [
      { status: "PLACED", _count: { _all: 1 }, _sum: { netAmountToPay: "20.00" } },
      { status: "VERIFIED_AND_CLEARED", _count: { _all: 1 }, _sum: { netAmountToPay: "80.00" } },
    ],
    escrowGroups: [
      { direction: "DEBIT", _count: { _all: 1 }, _sum: { amount: "80.00" } },
      { direction: "CREDIT", _count: { _all: 1 }, _sum: { amount: "80.00" } },
    ],
    vouchers: [
      { id: "committed-voucher", status: "COMMITTED_TO_ORDER", committedOrder: { id: "placed-order", status: "PLACED" } },
      { id: "settled-voucher", status: "REDEEMED_AND_SETTLED", committedOrder: { id: "cleared-order", status: "VERIFIED_AND_CLEARED" } },
    ],
    openOrders: [
      { id: "placed-order", status: "PLACED", voucherId: "committed-voucher", voucher: { status: "COMMITTED_TO_ORDER" } },
    ],
    clearedOrders: [{
      id: "cleared-order",
      voucherId: "settled-voucher",
      netAmountToPay: "80.00",
      voucher: { status: "REDEEMED_AND_SETTLED" },
      escrowTransactions: [
        { direction: "DEBIT", amount: "80.00" },
        { direction: "CREDIT", amount: "80.00" },
      ],
    }],
  }), { now, thresholdMinutes: 45 });

  assert.equal(result.balanced, true);
  assert.deepEqual(result.mismatches, []);
  assert.equal(result.totals.inEscrowETB, "20.00");
  assert.equal(result.totals.clearedNetETB, "80.00");
  assert.equal(result.totals.escrowDebitETB, "80.00");
  assert.equal(result.totals.escrowCreditETB, "80.00");
});

test("reconciliation identifies ledger, voucher, duplicate-credit, and stale-handshake issues", async () => {
  const now = new Date("2026-12-01T10:00:00.000Z");
  const staleSince = new Date("2026-12-01T08:30:00.000Z");
  const result = await runReconciliation(createPrisma({
    vouchers: [
      { id: "orphan-voucher", status: "COMMITTED_TO_ORDER", committedOrder: null },
      { id: "not-cleared-voucher", status: "REDEEMED_AND_SETTLED", committedOrder: { id: "open-order", status: "PLACED" } },
    ],
    openOrders: [
      { id: "open-order", status: "PLACED", voucherId: "missing-voucher", voucher: { status: "ALLOCATED" } },
    ],
    clearedOrders: [{
      id: "cleared-order",
      voucherId: "committed-voucher",
      netAmountToPay: "80.00",
      voucher: { status: "COMMITTED_TO_ORDER" },
      escrowTransactions: [{ direction: "DEBIT", amount: "79.99" }],
    }, {
      id: "cleared-order-without-ledger",
      voucherId: null,
      netAmountToPay: "10.00",
      voucher: null,
      escrowTransactions: [],
    }],
    creditsOnUnclearedOrders: [{
      id: "early-credit",
      orderId: "open-order",
      order: { status: "PLACED" },
    }],
    creditCounts: [{ orderId: "cleared-order", _count: { _all: 2 } }],
    staleHandshakeOrders: [{
      id: "stale-order",
      arrivedAt: staleSince,
      createdAt: new Date("2026-12-01T08:00:00.000Z"),
    }],
  }), { now, thresholdMinutes: 60 });

  const types = new Set(result.mismatches.map((item) => item.type));
  assert.equal(result.balanced, false);
  assert.ok(types.has("VOUCHER_COMMITTED_WITHOUT_ORDER"));
  assert.ok(types.has("VOUCHER_SETTLED_WITHOUT_CLEARED_ORDER"));
  assert.ok(types.has("ORDER_ACTIVE_WITHOUT_COMMITTED_VOUCHER"));
  assert.ok(types.has("ORDER_CLEARED_WITHOUT_ESCROW_CREDIT"));
  assert.ok(types.has("ORDER_CLEARED_WITHOUT_ESCROW_DEBIT"));
  assert.ok(types.has("ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT"));
  assert.ok(types.has("ESCROW_CREDIT_ON_UNCLEARED_ORDER"));
  assert.ok(types.has("DUPLICATE_ESCROW_CREDIT"));
  assert.ok(types.has("ESCROW_AMOUNT_MISMATCH"));
  assert.ok(types.has("PENDING_HANDSHAKE_TOO_LONG"));
  assert.equal(result.mismatchCounts.PENDING_HANDSHAKE_TOO_LONG, 1);
  assert.equal(result.mismatches.find((item) => item.type === "PENDING_HANDSHAKE_TOO_LONG").ageMinutes, 90);
});

test("reconciliation rejects an invalid pending-handshake threshold", async () => {
  await assert.rejects(
    runReconciliation(createPrisma(), { thresholdMinutes: 0 }),
    /HANDSHAKE_PENDING_ALERT_MINUTES must be a positive whole number/,
  );
});
