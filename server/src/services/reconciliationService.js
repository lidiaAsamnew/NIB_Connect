// Escrow reconciliation (Student 3, Week 5).
//
// Compares vouchers, orders and escrow ledger rows and reports anything that does not
// add up. In a healthy system `mismatches` is empty. Read-only: it never changes data.
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../../generated/prisma/client";

const D = (v) => new Prisma.Decimal(v ?? 0);
const money = (v) => D(v).toFixed(2);

export const MISMATCH_TYPES = {
  VOUCHER_COMMITTED_WITHOUT_ORDER: "Voucher is COMMITTED_TO_ORDER but no active order uses it.",
  VOUCHER_SETTLED_WITHOUT_CLEARED_ORDER: "Voucher is REDEEMED_AND_SETTLED but its order is not VERIFIED_AND_CLEARED.",
  ORDER_ACTIVE_WITHOUT_COMMITTED_VOUCHER: "Open order whose voucher is missing or not COMMITTED_TO_ORDER.",
  ORDER_CLEARED_WITHOUT_ESCROW_CREDIT: "Order is VERIFIED_AND_CLEARED but the supplier has no escrow CREDIT.",
  ORDER_CLEARED_WITHOUT_ESCROW_DEBIT: "Order is VERIFIED_AND_CLEARED but there is no escrow DEBIT.",
  ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT: "Order is VERIFIED_AND_CLEARED but its voucher is not REDEEMED_AND_SETTLED.",
  ESCROW_CREDIT_ON_UNCLEARED_ORDER: "Supplier was credited but the order is not VERIFIED_AND_CLEARED.",
  DUPLICATE_ESCROW_CREDIT: "Order has more than one escrow CREDIT (double settlement).",
  ESCROW_AMOUNT_MISMATCH: "Escrow amount differs from the order's netAmountToPay.",
};

const OPEN_STATUSES = ["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE"];

function mismatch(type, ids, extra = {}) {
  return { type, description: MISMATCH_TYPES[type], ...ids, ...extra };
}

export async function runReconciliation() {
  const [
    voucherGroups,
    orderGroups,
    escrowGroups,
    committedVouchers,
    settledVouchers,
    openOrders,
    clearedOrders,
    creditsOnUnclearedOrders,
    creditCounts,
  ] = await Promise.all([
    prisma.voucher.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amount: true } }),
    prisma.order.groupBy({ by: ["status"], _count: { _all: true }, _sum: { netAmountToPay: true } }),
    prisma.escrowTransaction.groupBy({
      by: ["direction"],
      where: { status: "SUCCESS" },
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.voucher.findMany({
      where: { status: "COMMITTED_TO_ORDER" },
      select: { id: true, committedOrder: { select: { id: true, status: true } } },
    }),
    prisma.voucher.findMany({
      where: { status: "REDEEMED_AND_SETTLED" },
      select: { id: true, committedOrder: { select: { id: true, status: true } } },
    }),
    prisma.order.findMany({
      where: { status: { in: OPEN_STATUSES } },
      select: { id: true, status: true, voucherId: true, voucher: { select: { status: true } } },
    }),
    prisma.order.findMany({
      where: { status: "VERIFIED_AND_CLEARED" },
      select: {
        id: true,
        voucherId: true,
        netAmountToPay: true,
        voucher: { select: { status: true } },
        escrowTransactions: { where: { status: "SUCCESS" }, select: { direction: true, amount: true } },
      },
    }),
    prisma.escrowTransaction.findMany({
      where: { direction: "CREDIT", status: "SUCCESS", order: { status: { not: "VERIFIED_AND_CLEARED" } } },
      select: { id: true, orderId: true, order: { select: { status: true } } },
    }),
    prisma.escrowTransaction.groupBy({
      by: ["orderId"],
      where: { direction: "CREDIT", status: "SUCCESS" },
      _count: { _all: true },
    }),
  ]);

  const mismatches = [];

  for (const v of committedVouchers) {
    if (!v.committedOrder || !OPEN_STATUSES.includes(v.committedOrder.status)) {
      // A committed voucher on a CLEARED order is reported below as ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT
      if (v.committedOrder?.status === "VERIFIED_AND_CLEARED") continue;
      mismatches.push(
        mismatch("VOUCHER_COMMITTED_WITHOUT_ORDER", { voucherId: v.id, orderId: v.committedOrder?.id ?? null })
      );
    }
  }

  for (const v of settledVouchers) {
    if (v.committedOrder?.status !== "VERIFIED_AND_CLEARED") {
      mismatches.push(
        mismatch("VOUCHER_SETTLED_WITHOUT_CLEARED_ORDER", {
          voucherId: v.id,
          orderId: v.committedOrder?.id ?? null,
          orderStatus: v.committedOrder?.status ?? null,
        })
      );
    }
  }

  for (const o of openOrders) {
    if (!o.voucherId || o.voucher?.status !== "COMMITTED_TO_ORDER") {
      mismatches.push(
        mismatch("ORDER_ACTIVE_WITHOUT_COMMITTED_VOUCHER", {
          orderId: o.id,
          voucherId: o.voucherId,
          orderStatus: o.status,
          voucherStatus: o.voucher?.status ?? null,
        })
      );
    }
  }

  for (const o of clearedOrders) {
    const credits = o.escrowTransactions.filter((t) => t.direction === "CREDIT");
    const debits = o.escrowTransactions.filter((t) => t.direction === "DEBIT");
    if (credits.length === 0) mismatches.push(mismatch("ORDER_CLEARED_WITHOUT_ESCROW_CREDIT", { orderId: o.id }));
    if (debits.length === 0) mismatches.push(mismatch("ORDER_CLEARED_WITHOUT_ESCROW_DEBIT", { orderId: o.id }));
    if (o.voucher?.status !== "REDEEMED_AND_SETTLED") {
      mismatches.push(
        mismatch("ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT", {
          orderId: o.id,
          voucherId: o.voucherId,
          voucherStatus: o.voucher?.status ?? null,
        })
      );
    }
    for (const t of o.escrowTransactions) {
      if (!D(t.amount).equals(o.netAmountToPay)) {
        mismatches.push(
          mismatch("ESCROW_AMOUNT_MISMATCH", {
            orderId: o.id,
            direction: t.direction,
            escrowAmount: money(t.amount),
            netAmountToPay: money(o.netAmountToPay),
          })
        );
      }
    }
  }

  for (const t of creditsOnUnclearedOrders) {
    mismatches.push(
      mismatch("ESCROW_CREDIT_ON_UNCLEARED_ORDER", {
        orderId: t.orderId,
        escrowTransactionId: t.id,
        orderStatus: t.order.status,
      })
    );
  }

  for (const c of creditCounts) {
    if (c._count._all > 1) {
      mismatches.push(mismatch("DUPLICATE_ESCROW_CREDIT", { orderId: c.orderId, creditCount: c._count._all }));
    }
  }

  const vCount = (s) => voucherGroups.find((g) => g.status === s)?._count._all ?? 0;
  const oGroup = (s) => orderGroups.find((g) => g.status === s);
  const eGroup = (d) => escrowGroups.find((g) => g.direction === d);

  const mismatchCounts = {};
  for (const m of mismatches) mismatchCounts[m.type] = (mismatchCounts[m.type] ?? 0) + 1;

  return {
    generatedAt: new Date(),
    balanced: mismatches.length === 0,
    committedVouchers: vCount("COMMITTED_TO_ORDER"),
    allocatedVouchers: vCount("ALLOCATED"),
    settledVouchers: vCount("REDEEMED_AND_SETTLED"),
    placedOrders: oGroup("PLACED")?._count._all ?? 0,
    dispatchedOrders: oGroup("DISPATCHED_IN_TRANSIT")?._count._all ?? 0,
    pendingHandshakeOrders: oGroup("DELIVERED_PENDING_HANDSHAKE")?._count._all ?? 0,
    clearedOrders: oGroup("VERIFIED_AND_CLEARED")?._count._all ?? 0,
    cancelledOrders: oGroup("CANCELLED")?._count._all ?? 0,
    escrowDebits: eGroup("DEBIT")?._count._all ?? 0,
    escrowCredits: eGroup("CREDIT")?._count._all ?? 0,
    totals: {
      clearedNetETB: money(oGroup("VERIFIED_AND_CLEARED")?._sum.netAmountToPay),
      escrowDebitETB: money(eGroup("DEBIT")?._sum.amount),
      escrowCreditETB: money(eGroup("CREDIT")?._sum.amount),
      // Money committed to open orders, still held in escrow
      inEscrowETB: money(
        OPEN_STATUSES.reduce((sum, s) => sum.plus(D(oGroup(s)?._sum.netAmountToPay)), D(0))
      ),
    },
    mismatchCounts,
    mismatches,
  };
}
