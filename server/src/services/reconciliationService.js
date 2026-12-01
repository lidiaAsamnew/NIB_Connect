const OPEN_ORDER_STATUSES = [
  "PLACED",
  "DISPATCHED_IN_TRANSIT",
  "DELIVERED_PENDING_HANDSHAKE",
];

const MISMATCH_TYPES = {
  VOUCHER_COMMITTED_WITHOUT_ORDER: "Voucher is COMMITTED_TO_ORDER but no active order uses it.",
  VOUCHER_SETTLED_WITHOUT_CLEARED_ORDER: "Voucher is REDEEMED_AND_SETTLED but its order is not VERIFIED_AND_CLEARED.",
  ORDER_ACTIVE_WITHOUT_COMMITTED_VOUCHER: "Open order whose voucher is missing or not COMMITTED_TO_ORDER.",
  ORDER_CLEARED_WITHOUT_ESCROW_CREDIT: "Cleared order has no successful escrow CREDIT.",
  ORDER_CLEARED_WITHOUT_ESCROW_DEBIT: "Cleared order has no successful escrow DEBIT.",
  ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT: "Cleared order's voucher is not REDEEMED_AND_SETTLED.",
  ESCROW_CREDIT_ON_UNCLEARED_ORDER: "Supplier was credited but the order is not VERIFIED_AND_CLEARED.",
  DUPLICATE_ESCROW_CREDIT: "Order has more than one successful escrow CREDIT.",
  ESCROW_AMOUNT_MISMATCH: "Escrow amount differs from the order's netAmountToPay.",
  PENDING_HANDSHAKE_TOO_LONG: "Order has been waiting for beneficiary confirmation beyond the configured threshold.",
};

function toCents(value) {
  if (value == null) return 0n;
  const formatted = typeof value.toFixed === "function"
    ? value.toFixed(2)
    : Number(value).toFixed(2);
  const negative = formatted.startsWith("-");
  const [whole, fraction = "00"] = formatted.replace("-", "").split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  return negative ? -cents : cents;
}

function formatCents(cents) {
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? "-" : ""}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

function money(value) {
  return formatCents(toCents(value));
}

function sumMoney(values) {
  return formatCents(values.reduce((total, value) => total + toCents(value), 0n));
}

function mapGroups(groups, valueKey) {
  return new Map(groups.map((group) => [group[valueKey], group]));
}

function makeMismatch(type, ids, detectedAt, extra = {}) {
  return {
    type,
    description: MISMATCH_TYPES[type],
    detectedAt: detectedAt.toISOString(),
    ...ids,
    ...extra,
  };
}

async function runReconciliation(prisma, {
  now = new Date(),
  thresholdMinutes = Number(process.env.HANDSHAKE_PENDING_ALERT_MINUTES || 60),
} = {}) {
  if (!Number.isSafeInteger(thresholdMinutes) || thresholdMinutes < 1) {
    throw new Error("HANDSHAKE_PENDING_ALERT_MINUTES must be a positive whole number.");
  }

  const cutoff = new Date(now.getTime() - thresholdMinutes * 60 * 1000);
  const [
    voucherGroups,
    orderGroups,
    escrowGroups,
    vouchers,
    openOrders,
    clearedOrders,
    creditsOnUnclearedOrders,
    creditCounts,
    staleHandshakeOrders,
  ] = await Promise.all([
    prisma.voucher.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.order.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { netAmountToPay: true },
    }),
    prisma.escrowTransaction.groupBy({
      by: ["direction"],
      where: { status: "SUCCESS" },
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.voucher.findMany({
      where: { status: { in: ["COMMITTED_TO_ORDER", "REDEEMED_AND_SETTLED"] } },
      select: { id: true, status: true, committedOrder: { select: { id: true, status: true } } },
    }),
    prisma.order.findMany({
      where: { status: { in: OPEN_ORDER_STATUSES } },
      select: { id: true, status: true, voucherId: true, voucher: { select: { status: true } } },
    }),
    prisma.order.findMany({
      where: { status: "VERIFIED_AND_CLEARED" },
      select: {
        id: true,
        voucherId: true,
        netAmountToPay: true,
        voucher: { select: { status: true } },
        escrowTransactions: {
          where: { status: "SUCCESS" },
          select: { direction: true, amount: true },
        },
      },
    }),
    prisma.escrowTransaction.findMany({
      where: {
        direction: "CREDIT",
        status: "SUCCESS",
        order: { status: { not: "VERIFIED_AND_CLEARED" } },
      },
      select: { id: true, orderId: true, order: { select: { status: true } } },
    }),
    prisma.escrowTransaction.groupBy({
      by: ["orderId"],
      where: { direction: "CREDIT", status: "SUCCESS" },
      _count: { _all: true },
    }),
    prisma.order.findMany({
      where: {
        status: "DELIVERED_PENDING_HANDSHAKE",
        OR: [
          { arrivedAt: { lte: cutoff } },
          { arrivedAt: null, createdAt: { lte: cutoff } },
        ],
      },
      select: { id: true, arrivedAt: true, createdAt: true },
    }),
  ]);

  const mismatches = [];
  for (const voucher of vouchers) {
    if (voucher.status === "COMMITTED_TO_ORDER") {
      if (!voucher.committedOrder || !OPEN_ORDER_STATUSES.includes(voucher.committedOrder.status)) {
        if (voucher.committedOrder?.status !== "VERIFIED_AND_CLEARED") {
          mismatches.push(makeMismatch(
            "VOUCHER_COMMITTED_WITHOUT_ORDER",
            { voucherId: voucher.id, orderId: voucher.committedOrder?.id ?? null },
            now,
          ));
        }
      }
    } else if (voucher.committedOrder?.status !== "VERIFIED_AND_CLEARED") {
      mismatches.push(makeMismatch(
        "VOUCHER_SETTLED_WITHOUT_CLEARED_ORDER",
        {
          voucherId: voucher.id,
          orderId: voucher.committedOrder?.id ?? null,
          orderStatus: voucher.committedOrder?.status ?? null,
        },
        now,
      ));
    }
  }

  for (const order of openOrders) {
    if (!order.voucherId || order.voucher?.status !== "COMMITTED_TO_ORDER") {
      mismatches.push(makeMismatch(
        "ORDER_ACTIVE_WITHOUT_COMMITTED_VOUCHER",
        {
          orderId: order.id,
          voucherId: order.voucherId,
          orderStatus: order.status,
          voucherStatus: order.voucher?.status ?? null,
        },
        now,
      ));
    }
  }

  for (const order of clearedOrders) {
    const credits = order.escrowTransactions.filter((transaction) => transaction.direction === "CREDIT");
    const debits = order.escrowTransactions.filter((transaction) => transaction.direction === "DEBIT");
    if (credits.length === 0) {
      mismatches.push(makeMismatch("ORDER_CLEARED_WITHOUT_ESCROW_CREDIT", { orderId: order.id }, now));
    }
    if (debits.length === 0) {
      mismatches.push(makeMismatch("ORDER_CLEARED_WITHOUT_ESCROW_DEBIT", { orderId: order.id }, now));
    }
    if (order.voucher?.status !== "REDEEMED_AND_SETTLED") {
      mismatches.push(makeMismatch(
        "ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT",
        {
          orderId: order.id,
          voucherId: order.voucherId,
          voucherStatus: order.voucher?.status ?? null,
        },
        now,
      ));
    }
    for (const transaction of order.escrowTransactions) {
      if (toCents(transaction.amount) !== toCents(order.netAmountToPay)) {
        mismatches.push(makeMismatch(
          "ESCROW_AMOUNT_MISMATCH",
          {
            orderId: order.id,
            direction: transaction.direction,
            escrowAmount: money(transaction.amount),
            netAmountToPay: money(order.netAmountToPay),
          },
          now,
        ));
      }
    }
  }

  for (const transaction of creditsOnUnclearedOrders) {
    mismatches.push(makeMismatch(
      "ESCROW_CREDIT_ON_UNCLEARED_ORDER",
      {
        orderId: transaction.orderId,
        escrowTransactionId: transaction.id,
        orderStatus: transaction.order.status,
      },
      now,
    ));
  }

  for (const group of creditCounts) {
    if (group._count._all > 1) {
      mismatches.push(makeMismatch(
        "DUPLICATE_ESCROW_CREDIT",
        { orderId: group.orderId, creditCount: group._count._all },
        now,
      ));
    }
  }

  for (const order of staleHandshakeOrders) {
    const waitingSince = order.arrivedAt || order.createdAt;
    mismatches.push(makeMismatch(
      "PENDING_HANDSHAKE_TOO_LONG",
      {
        orderId: order.id,
        waitingSince: waitingSince.toISOString(),
        ageMinutes: Math.floor((now.getTime() - waitingSince.getTime()) / 60000),
        thresholdMinutes,
      },
      now,
    ));
  }

  const voucherByStatus = mapGroups(voucherGroups, "status");
  const orderByStatus = mapGroups(orderGroups, "status");
  const escrowByDirection = mapGroups(escrowGroups, "direction");
  const voucherCount = (status) => voucherByStatus.get(status)?._count._all ?? 0;
  const orderGroup = (status) => orderByStatus.get(status);
  const escrowGroup = (direction) => escrowByDirection.get(direction);

  const mismatchCounts = {};
  for (const item of mismatches) {
    mismatchCounts[item.type] = (mismatchCounts[item.type] ?? 0) + 1;
  }

  return {
    generatedAt: now.toISOString(),
    thresholdMinutes,
    balanced: mismatches.length === 0,
    committedVouchers: voucherCount("COMMITTED_TO_ORDER"),
    allocatedVouchers: voucherCount("ACTIVE") + voucherCount("ALLOCATED"),
    settledVouchers: voucherCount("REDEEMED") + voucherCount("REDEEMED_AND_SETTLED"),
    placedOrders: orderGroup("PLACED")?._count._all ?? 0,
    dispatchedOrders: orderGroup("DISPATCHED_IN_TRANSIT")?._count._all ?? 0,
    pendingHandshakeOrders: orderGroup("DELIVERED_PENDING_HANDSHAKE")?._count._all ?? 0,
    clearedOrders: orderGroup("VERIFIED_AND_CLEARED")?._count._all ?? 0,
    cancelledOrders: orderGroup("CANCELLED")?._count._all ?? 0,
    escrowDebits: escrowGroup("DEBIT")?._count._all ?? 0,
    escrowCredits: escrowGroup("CREDIT")?._count._all ?? 0,
    totals: {
      clearedNetETB: money(orderGroup("VERIFIED_AND_CLEARED")?._sum.netAmountToPay),
      escrowDebitETB: money(escrowGroup("DEBIT")?._sum.amount),
      escrowCreditETB: money(escrowGroup("CREDIT")?._sum.amount),
      inEscrowETB: sumMoney(OPEN_ORDER_STATUSES.map((status) => orderGroup(status)?._sum.netAmountToPay)),
    },
    mismatchCounts,
    mismatches,
  };
}

module.exports = { runReconciliation };
