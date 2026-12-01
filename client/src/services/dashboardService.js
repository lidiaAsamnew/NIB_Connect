import api from "./api.js";
import { createDemoBeneficiaryService } from "./beneficiaryDemoService.js";
import { createOrderingDemoProvider } from "./orderingDemoService.js";
import { getMyVouchers } from "./voucherService.js";

function unwrapOrders(body) {
  const orders = Array.isArray(body) ? body : body?.success === true && Array.isArray(body.data) ? body.data : null;
  if (!orders) throw new Error("The order service returned an unexpected response.");
  return orders;
}

export function createDashboardService(ownerId, { demo = false } = {}) {
  if (demo) {
    const beneficiary = createDemoBeneficiaryService(ownerId);
    const ordering = createOrderingDemoProvider(ownerId);
    return { load: async ({ signal } = {}) => {
      const [{ vouchers }, orders] = await Promise.all([
        beneficiary.getMyVouchers({ signal }).then((vouchers) => ({ vouchers })),
        ordering.getOrders({ signal }),
      ]);
      return summarize(vouchers, orders);
    } };
  }
  return { load: async ({ signal } = {}) => {
    const [vouchers, orderResponse] = await Promise.all([
      getMyVouchers({ signal }),
      api.get("/orders", { signal }),
    ]);
    return summarize(vouchers, unwrapOrders(orderResponse.data));
  } };
}

function amountOf(voucher) {
  const amount = Number(voucher?.amount);
  return Number.isFinite(amount) ? amount : 0;
}

export function summarize(vouchers, orders) {
  const activeVouchers = vouchers.filter((voucher) => voucher.status === "ALLOCATED");
  const committedVouchers = vouchers.filter((voucher) => voucher.status === "COMMITTED_TO_ORDER");
  const settledVouchers = vouchers.filter((voucher) => voucher.status === "REDEEMED_AND_SETTLED");
  const isLive = (voucher) => !voucher.expiryDate || Date.parse(voucher.expiryDate) > Date.now();
  const normalizedOrders = orders.map((order) => ({
    ...order,
    id: String(order.id ?? order.orderId ?? ""),
    createdAt: order.createdAt ?? order.orderDate ?? "",
    voucherStatus: order.voucherStatus ?? vouchers.find((voucher) => String(voucher.id) === String(order.voucherId))?.status,
    supplierLabel: (order.items ?? []).map((item) => item.supplier?.name).filter(Boolean).filter((name, index, list) => list.indexOf(name) === index).join(", ") || order.supplierName || "Supplier details unavailable",
  })).filter((order) => order.id);
  const byStatus = (status) => normalizedOrders.filter((order) => order.status === status).length;
  const discountsMinor = normalizedOrders.reduce((sum, order) => sum + (Number.isFinite(order.discountMinor) ? order.discountMinor : 0), 0);
  const clearedMinor = normalizedOrders.filter((order) => order.status === "VERIFIED_AND_CLEARED").reduce((sum, order) => sum + (Number.isFinite(order.netMinor) ? order.netMinor : 0), 0);
  const recentOrders = [...normalizedOrders].sort((a, b) => Date.parse(b.clearedAt ?? b.createdAt) - Date.parse(a.clearedAt ?? a.createdAt)).slice(0, 5);
  return {
    vouchers: {
      allocated: activeVouchers.reduce((sum, voucher) => sum + amountOf(voucher), 0),
      available: activeVouchers.filter(isLive).reduce((sum, voucher) => sum + amountOf(voucher), 0),
      committed: committedVouchers.reduce((sum, voucher) => sum + amountOf(voucher), 0),
      settled: settledVouchers.reduce((sum, voucher) => sum + amountOf(voucher), 0),
      currency: vouchers.find((voucher) => voucher.currency)?.currency ?? "",
    },
    orders: {
      total: normalizedOrders.length,
      placed: byStatus("PLACED"),
      dispatched: byStatus("DISPATCHED_IN_TRANSIT"),
      pendingOtp: byStatus("DELIVERED_PENDING_HANDSHAKE"),
      cleared: byStatus("VERIFIED_AND_CLEARED"),
      pendingOrder: normalizedOrders.find((order) => order.status === "DELIVERED_PENDING_HANDSHAKE") ?? null,
      latestOrder: recentOrders[0] ?? null,
    },
    savingsMinor: discountsMinor,
    clearedMinor,
    currency: normalizedOrders.find((order) => order.currency)?.currency ?? "",
    recentOrders,
  };
}
