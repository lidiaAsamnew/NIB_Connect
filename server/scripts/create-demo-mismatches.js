// DEV/TEST ONLY: deliberately breaks the books so GET /api/ops/reconciliation has
// mismatches to show (for the Week 5 demo/screenshot). Refuses to run in production.
// Undo by re-seeding:  npx tsx prisma/seed.js
//
//   npx tsx scripts/create-demo-mismatches.js
//
// Creates:
//   1. a voucher COMMITTED_TO_ORDER that no order uses   -> VOUCHER_COMMITTED_WITHOUT_ORDER
//   2. an order VERIFIED_AND_CLEARED with no escrow rows -> ORDER_CLEARED_WITHOUT_ESCROW_CREDIT / _DEBIT
//      and its voucher left COMMITTED                   -> ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT
import { prisma } from "../src/lib/prisma.js";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to create demo mismatches in production.");
  process.exit(1);
}

const startup = await prisma.startupProfile.findFirst({ orderBy: { businessName: "asc" } });
const supplier = await prisma.supplierProfile.findFirst({ where: { isVerified: true } });
const operator = await prisma.user.findFirst({ where: { role: "NIB_SYSTEM_OPERATOR" } });
if (!startup || !supplier || !operator) {
  console.error("Seed the database first: npx tsx prisma/seed.js");
  process.exit(1);
}

const orphanVoucher = await prisma.voucher.create({
  data: { startupId: startup.id, amount: "1000.00", status: "COMMITTED_TO_ORDER", allocatedById: operator.id },
});

const brokenVoucher = await prisma.voucher.create({
  data: { startupId: startup.id, amount: "5000.00", status: "COMMITTED_TO_ORDER", allocatedById: operator.id },
});
const brokenOrder = await prisma.order.create({
  data: {
    startupId: startup.id,
    supplierId: supplier.id,
    voucherId: brokenVoucher.id,
    grossAmount: "1000.00",
    discountApplied: "100.00",
    netAmountToPay: "900.00",
    status: "VERIFIED_AND_CLEARED",
    clearedAt: new Date(),
  },
});

console.log("Demo mismatches created:");
console.log("  VOUCHER_COMMITTED_WITHOUT_ORDER          voucher", orphanVoucher.id);
console.log("  ORDER_CLEARED_WITHOUT_ESCROW_CREDIT/DEBIT order  ", brokenOrder.id);
console.log("  ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT  order  ", brokenOrder.id);
console.log("Undo with: npx tsx prisma/seed.js");
await prisma.$disconnect();
