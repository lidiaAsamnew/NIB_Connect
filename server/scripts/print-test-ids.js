// Prints the seeded IDs used by scripts/curl-smoke-test.sh (run after: npx tsx prisma/seed.js)
import { prisma } from "../src/lib/prisma.js";
const users = await prisma.user.findMany({ include: { startupProfile: true, supplierProfile: true } });
const by = (e) => users.find((u) => u.email === e);
const orders = await prisma.order.findMany();
const o = (s) => orders.find((x) => x.status === s)?.id;
const v = await prisma.voucher.findFirst({ where: { status: "ALLOCATED" } });
const p = await prisma.product.findMany({ orderBy: { name: "asc" } });
const out = {
  OP: by("operator@nib.test").id, OWNER: by("startup@test.com").id, SUP: by("supplier@test.com").id,
  SUP2: by("supplier2@test.com").id, SUP_PROFILE: by("supplier@test.com").supplierProfile.id,
  STARTUP: by("startup@test.com").startupProfile.id, OWNER2: by("startup2@test.com").id, EU: by("eu.officer@test.com").id,
  O_PLACED: o("PLACED"), O_DISP: o("DISPATCHED_IN_TRANSIT"), O_PEND: orders.find((x) => x.status === "DELIVERED_PENDING_HANDSHAKE" && x.otpExpiresAt > new Date())?.id,
  O_EXPIRED: orders.find((x) => x.status === "DELIVERED_PENDING_HANDSHAKE" && x.otpExpiresAt <= new Date())?.id,
  O_CLEARED: o("VERIFIED_AND_CLEARED"), V_ALLOC: v.id, P_CEMENT: p.find((x) => x.name.startsWith("Cement")).id,
};
for (const [k, val] of Object.entries(out)) console.log(`${k}=${val}`);
await prisma.$disconnect();
