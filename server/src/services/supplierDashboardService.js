const LOW_STOCK_THRESHOLD = 10;
const STATUSES = ["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE", "VERIFIED_AND_CLEARED"];
const DAY = 86400000;

function dateRange(query = {}, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = [7, 30, 90].includes(Number(query.days)) ? Number(query.days) : 30;
  const parse = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
    const date = new Date(value + "T00:00:00.000Z");
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
  };
  const from = query.from ? parse(query.from) : new Date(today.getTime() - (days - 1) * DAY);
  const to = query.to ? parse(query.to) : today;
  if (!from || !to || from > to || to - from > 365 * DAY) {
    const error = new Error("Choose a valid date range of up to 366 days.");
    error.status = 400;
    throw error;
  }
  return { from, until: new Date(to.getTime() + DAY), fromDate: from.toISOString().slice(0, 10), toDate: to.toISOString().slice(0, 10) };
}

function money(value) { return value == null ? "0.00" : value.toFixed(2); }
function cents(value) {
  const text = money(value);
  const negative = text.startsWith("-");
  const [whole, fraction] = text.replace("-", "").split(".");
  return (BigInt(whole) * 100n + BigInt(fraction)) * (negative ? -1n : 1n);
}
function fromCents(value) {
  const sign = value < 0n ? "-" : "";
  const n = value < 0n ? -value : value;
  return sign + String(n / 100n) + "." + String(n % 100n).padStart(2, "0");
}

async function supplierInventoryAlerts(prisma, supplierId, query = {}) {
  const productStatus = ["active", "inactive", "low", "out"].includes(query.productStatus) ? query.productStatus : "all";
  const productSearch = String(query.productSearch || "").trim().slice(0, 255);
  return prisma.product.findMany({
      where: { supplierId, ...(productStatus === "inactive" ? { isActive: false } : productStatus === "active" ? { isActive: true } : {
        isActive: true, stockQuantity: productStatus === "out" ? 0 : productStatus === "low" ? { gt: 0, lte: LOW_STOCK_THRESHOLD } : { lte: LOW_STOCK_THRESHOLD },
      }), ...(productSearch ? { name: { contains: productSearch } } : {}) },
      select: { id: true, name: true, description: true, unitPrice: true, stockQuantity: true, isActive: true },
      orderBy: [{ stockQuantity: "asc" }, { name: "asc" }], take: 20,
  });
}

async function supplierDashboard(prisma, supplierId, query = {}, now = new Date()) {
  const range = dateRange(query, now);
  const status = STATUSES.includes(query.status) ? query.status : undefined;
  const search = String(query.search || "").trim().slice(0, 255);
  const [totalProducts, activeProducts, lowStockProducts, outOfStockProducts, inventoryAlerts] = await Promise.all([
    prisma.product.count({ where: { supplierId } }),
    prisma.product.count({ where: { supplierId, isActive: true } }),
    prisma.product.count({ where: { supplierId, isActive: true, stockQuantity: { gt: 0, lte: LOW_STOCK_THRESHOLD } } }),
    prisma.product.count({ where: { supplierId, isActive: true, stockQuantity: 0 } }),
    supplierInventoryAlerts(prisma, supplierId, query),
  ]);
  const inventory = { totalProducts, activeProducts, lowStockProducts, outOfStockProducts };
  const base = { inventory, inventoryAlerts, range: { from: range.fromDate, to: range.toDate } };
  // The shared Order and EscrowTransaction models are supplied by the order workflow.
  if (!prisma.order || !prisma.escrowTransaction) return { ...base, operations: null };
  const createdAt = { gte: range.from, lt: range.until };
  const orderWhere = { supplierId, createdAt };
  const clearedWhere = { supplierId, status: "VERIFIED_AND_CLEARED", clearedAt: createdAt };
  const [groups, sales, settled, trendRows, orders] = await Promise.all([
    prisma.order.groupBy({ by: ["status"], where: orderWhere, _count: { _all: true } }),
    prisma.order.aggregate({ where: { ...orderWhere, status: { not: "CANCELLED" } }, _sum: { grossAmount: true } }),
    prisma.order.aggregate({ where: clearedWhere, _count: { _all: true }, _sum: { discountApplied: true } }),
    prisma.escrowTransaction.findMany({ where: { direction: "CREDIT", status: "SUCCESS", order: clearedWhere },
      select: { amount: true, order: { select: { clearedAt: true } } } }),
    prisma.order.findMany({
      where: { ...orderWhere, ...(status ? { status } : {}), ...(search ? { OR: [
        { id: { contains: search } }, { waybillCode: { contains: search } }, { startup: { businessName: { contains: search } } },
      ] } : {}) },
      select: { id: true, status: true, waybillCode: true, netAmountToPay: true, createdAt: true, dispatchedAt: true,
        startup: { select: { businessName: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 25,
    }),
  ]);
  const ordersByStatus = Object.fromEntries([...STATUSES, "CANCELLED"].map(s => [s, 0]));
  for (const group of groups) if (group.status in ordersByStatus) ordersByStatus[group.status] = group._count._all;
  const daily = new Map();
  let total = 0n;
  for (const row of trendRows) {
    const day = new Date(row.order.clearedAt).toISOString().slice(0, 10);
    const amount = cents(row.amount);
    daily.set(day, (daily.get(day) || 0n) + amount);
    total += amount;
  }
  const trend = [];
  for (let time = range.from.getTime(); time < range.until.getTime(); time += DAY) {
    const date = new Date(time).toISOString().slice(0, 10);
    trend.push({ date, amount: fromCents(daily.get(date) || 0n) });
  }
  return { ...base, operations: {
    ordersByStatus, totalOrders: Object.values(ordersByStatus).reduce((a, b) => a + b, 0),
    totalSalesValue: money(sales._sum.grossAmount), totalSettledValue: fromCents(total),
    totalDiscountGiven: money(settled._sum.discountApplied), settledOrders: settled._count._all,
    pendingDispatchCount: ordersByStatus.PLACED, trend,
    orders: orders.map(order => ({ ...order, netAmountToPay: money(order.netAmountToPay) })),
  } };
}

module.exports = { supplierDashboard, supplierInventoryAlerts, dateRange, LOW_STOCK_THRESHOLD };
