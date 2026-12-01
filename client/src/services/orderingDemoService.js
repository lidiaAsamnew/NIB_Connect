import { calculateLine, calculatePreview, isCatalogProduct, OrderingError, validateOrder } from "../utils/ordering.js";
import { addDemoClearingNotifications } from "./notificationService.js";

// Demo-only frontend view models. No HTTP requests or backend response schemas.
const suppliers = [
  { id: "demo-supplier-green", name: "GreenGrow Suppliers", verified: true, tier: 1, location: "Addis Ababa" },
  { id: "demo-supplier-agri", name: "AgriTech Co.", verified: true, tier: 1, location: "Oromia" },
  { id: "demo-supplier-farm", name: "FarmPlus Ltd.", verified: true, tier: 1, location: "Addis Ababa" },
  { id: "demo-supplier-build", name: "BuildGreen Ltd.", verified: true, tier: 1, location: "Amhara" },
];

const definitions = [
  ["fertilizer", "Organic Fertilizer", 0, 500, 10, 50, "Fertilizers", "fertilizer", "An organic blend to support healthy soil and productive crops.", ["Organic blend", "Supports soil health", "Suitable for vegetable gardens"]],
  ["seeds", "Improved Seeds", 1, 800, 0, 100, "Seeds", "seeds", "A selected seed mix for your next growing season.", ["Selected seed mix", "Ready for planting", "Suitable for small farms"]],
  ["irrigation", "Drip Irrigation Kit", 2, 1200, 0, 75, "Irrigation", "irrigation", "A practical drip kit for steady, targeted watering.", ["Targeted watering", "Simple installation", "Suitable for garden beds"]],
  ["tools", "Garden Tools Set", 3, 980, 0, 60, "Tools", "tools", "Everyday hand tools for planting and tending your garden.", ["Comfortable handles", "Essential hand tools", "Easy to store"]],
  ["compost", "Garden Compost", 0, 350, 5, 24, "Fertilizers", "fertilizer", "A soil improver for garden beds and growing containers.", ["For garden beds", "Easy to apply"]],
  ["tomato-seeds", "Tomato Seeds", 1, 450, 0, 180, "Seeds", "seeds", "Vegetable seeds for your kitchen garden or small farm.", ["Vegetable seeds", "Planting-ready pack"]],
  ["sprinkler", "Garden Sprinkler Kit", 2, 1600, 8, 15, "Irrigation", "irrigation", "A watering kit for wider coverage across garden beds.", ["Wide watering coverage", "Reusable kit"]],
  ["potting-mix", "Potting Soil Mix", 0, 650, 0, 45, "Fertilizers", "fertilizer", "A growing mix for pots, seedlings, and raised beds.", ["For containers", "Supports seedlings"]],
  ["seed-trays", "Seed Starter Pack", 1, 300, 5, 85, "Seeds", "seeds", "A starter seed selection for new growers.", ["Starter selection", "Compact pack"]],
  ["hand-tools", "Planting Hand Tools", 3, 500, 0, 30, "Tools", "tools", "Compact tools for planting, loosening soil, and weeding.", ["Compact tools", "For everyday use"]],
  ["hose", "Drip Hose Set", 2, 720, 0, 50, "Irrigation", "irrigation", "A hose set for extending your drip watering setup.", ["Flexible setup", "Targeted watering"]],
  ["pruning-tools", "Pruning Tools", 3, 560, 0, 0, "Tools", "tools", "Hand tools for routine garden pruning and maintenance.", ["For garden care", "Easy to handle"]],
];

function seedProducts() {
  return definitions.map(([id, name, supplierIndex, price, discountPercent, stock, category, imageKey, description, highlights]) => ({
    id: `demo-product-${id}`, name, supplier: { ...suppliers[supplierIndex] }, unitPriceMinor: price * 100, currency: "ETB", discountPercent, stock, category, imageKey, description, highlights, active: true,
  }));
}

export function createOrderingDemoProvider(ownerId, { storage, delay = 180, now = Date.now } = {}) {
  if (!ownerId) throw new OrderingError("Sign in as a startup owner to view your orders.");
  if (!storage) { try { storage = globalThis.sessionStorage; } catch { /* In-memory preview remains available. */ } }
  const key = `nib_ordering_demo_v1:${encodeURIComponent(ownerId)}`;
  let memory;
  const clone = (value) => structuredClone(value);
  const write = (data) => {
    memory = JSON.stringify(data);
    try { storage?.setItem(key, memory); } catch { /* In-memory preview remains available. */ }
  };
  const seed = () => {
    const products = seedProducts();
    const timestamp = now();
    const vouchers = [
      { id: "DEMO-VCH-101", balanceMinor: 500000, currency: "ETB", status: "ALLOCATED", expiryDate: new Date(timestamp + 30 * 86400000).toISOString() },
      { id: "DEMO-VCH-102", balanceMinor: 150000, currency: "ETB", status: "ALLOCATED", expiryDate: null },
      { id: "DEMO-VCH-103", balanceMinor: 250000, currency: "ETB", status: "COMMITTED_TO_ORDER", expiryDate: null },
      { id: "DEMO-VCH-104", balanceMinor: 100000, currency: "ETB", status: "REDEEMED_AND_SETTLED", expiryDate: null },
      { id: "DEMO-VCH-105", balanceMinor: 400000, currency: "ETB", status: "ALLOCATED", expiryDate: new Date(timestamp - 86400000).toISOString() },
    ];
    const orders = ["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE", "VERIFIED_AND_CLEARED"].map((status, index) => {
      const product = products[index];
      const amounts = calculateLine(product, 2);
      return { id: `ORD-DEMO-00${index + 1}`, ownerId, status, createdAt: new Date(timestamp - (index + 1) * 86400000).toISOString(), currency: "ETB", ...amounts, voucherId: `DEMO-VCH-10${index + 1}`, ...(status === "DELIVERED_PENDING_HANDSHAKE" ? { otpExpiresAt: new Date(timestamp + 10 * 60000).toISOString() } : {}), ...(status === "VERIFIED_AND_CLEARED" ? { voucherStatus: "REDEEMED_AND_SETTLED", clearedAt: new Date(timestamp - 4 * 3600000).toISOString(), clearingReference: `DEMO-TXN-${index + 1}` } : {}), items: [{ productId: product.id, name: product.name, imageKey: product.imageKey, supplier: clone(product.supplier), quantity: 2, unitPriceMinor: product.unitPriceMinor, discountPercent: product.discountPercent, ...amounts }] };
    });
    return { products, vouchers, orders };
  };
  const read = () => {
    let serialized = memory;
    if (!serialized) { try { serialized = storage?.getItem(key); } catch { /* Use the in-memory preview. */ } }
    if (!serialized) { const data = seed(); write(data); return data; }
    try {
      const data = JSON.parse(serialized);
      if (!Array.isArray(data.products) || !Array.isArray(data.vouchers) || !Array.isArray(data.orders)) throw new Error();
      return data;
    } catch { throw new OrderingError("The local ordering preview could not be loaded. Please open it in a new tab."); }
  };
  const pause = (signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Request cancelled", "AbortError"));
    const abort = () => { clearTimeout(timer); reject(new DOMException("Request cancelled", "AbortError")); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, delay);
    signal?.addEventListener("abort", abort, { once: true });
  });

  return {
    getProducts: async ({ signal } = {}) => { await pause(signal); return clone(read().products.filter(isCatalogProduct)); },
    getProduct: async (id, { signal } = {}) => { await pause(signal); return clone(read().products.find((product) => product.id === id && isCatalogProduct(product)) ?? null); },
    getPlacementData: async ({ signal } = {}) => { await pause(signal); const data = read(); return clone({ products: data.products, vouchers: data.vouchers }); },
    getOrders: async ({ signal } = {}) => { await pause(signal); return clone(read().orders.filter((order) => order.ownerId === ownerId)); },
    getOrder: async (id, { signal } = {}) => { await pause(signal); return clone(read().orders.find((order) => order.id === id && order.ownerId === ownerId) ?? null); },
    confirmDelivery: async (id, otp, { signal } = {}) => {
      await pause(signal);
      const data = read();
      const order = data.orders.find((entry) => entry.id === id && entry.ownerId === ownerId);
      if (!order) throw new OrderingError("This order is unavailable.");
      if (order.status === "VERIFIED_AND_CLEARED") throw new OrderingError("This order has already been verified and cleared.");
      if (order.status !== "DELIVERED_PENDING_HANDSHAKE") throw new OrderingError("Delivery confirmation is not available yet.");
      if (otp === "999999") throw new OrderingError("OTP_EXPIRED");
      if (otp !== "123456") throw new OrderingError("INVALID_OTP");
      const clearedAt = new Date(now()).toISOString();
      order.status = "VERIFIED_AND_CLEARED";
      order.voucherStatus = "REDEEMED_AND_SETTLED";
      order.clearedAt = clearedAt;
      order.clearingReference = `DEMO-TXN-${id.slice(-3)}-${now()}`;
      delete order.otpExpiresAt;
      const voucher = data.vouchers.find((entry) => entry.id === order.voucherId);
      if (voucher) voucher.status = "REDEEMED_AND_SETTLED";
      write(data);
      addDemoClearingNotifications(ownerId, id, order.voucherId);
      return clone({ order, receipt: { orderId: order.id, supplierName: order.items[0]?.supplier?.name ?? "Supplier", startupBusinessName: "Demo Startup", grossMinor: order.grossMinor, discountMinor: order.discountMinor, netMinor: order.netMinor, voucherId: order.voucherId, voucherStatus: "REDEEMED_AND_SETTLED", orderStatus: "VERIFIED_AND_CLEARED", clearingReference: order.clearingReference, clearedAt } });
    },
    placeOrder: async (draft, { signal } = {}) => {
      await pause(signal);
      const data = read();
      const voucher = data.vouchers.find((entry) => entry.id === draft.voucherId);
      const errors = validateOrder(draft.items, data.products, voucher, now());
      if (Object.keys(errors).length) throw new OrderingError(Object.values(errors)[0]);
      const preview = calculatePreview(draft.items, data.products, voucher);
      const order = {
        id: `ORD-DEMO-${String(data.orders.length + 1).padStart(3, "0")}`,
        ownerId, createdAt: new Date(now()).toISOString(), status: "PLACED", currency: voucher.currency, voucherId: voucher.id,
        grossMinor: preview.grossMinor, discountMinor: preview.discountMinor, netMinor: preview.netMinor,
        items: preview.lines.map((line) => ({ productId: line.product.id, name: line.product.name, imageKey: line.product.imageKey, supplier: clone(line.product.supplier), quantity: line.quantity, unitPriceMinor: line.product.unitPriceMinor, discountPercent: line.product.discountPercent, grossMinor: line.grossMinor, discountMinor: line.discountMinor, netMinor: line.netMinor })),
      };
      for (const line of preview.lines) data.products.find((product) => product.id === line.product.id).stock -= line.quantity;
      voucher.status = "COMMITTED_TO_ORDER";
      voucher.balanceMinor = preview.remainingMinor;
      data.orders.unshift(order);
      write(data);
      return clone(order);
    },
  };
}
