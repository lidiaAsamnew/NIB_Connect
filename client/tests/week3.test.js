import assert from "node:assert/strict";
import test from "node:test";
import { createOrderingDemoProvider } from "../src/services/orderingDemoService.js";
import { createOrderingService } from "../src/services/orderingService.js";
import { getBeneficiaryErrorMessage } from "../src/services/beneficiaryContract.js";
import { calculateLine, calculatePreview, filterProducts, formatMoney, ORDER_STATUSES, OrderingError, parseQuantity, validateOrder } from "../src/utils/ordering.js";

const timestamp = Date.parse("2026-11-15T10:00:00Z");
function fixture(ownerId = "week3-owner") {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const provider = (owner = ownerId, options = {}) => createOrderingDemoProvider(owner, { storage, delay: 0, now: () => timestamp, ...options });
  return { values, storage, provider, service: provider() };
}
const draft = (voucherId = "DEMO-VCH-101") => ({ voucherId, items: [{ productId: "demo-product-fertilizer", quantity: 2 }, { productId: "demo-product-seeds", quantity: 1 }] });

test("preview uses gross prices and each product's actual discount rate", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  const result = calculatePreview(draft().items, products, vouchers[0]);
  assert.deepEqual([result.grossMinor, result.discountMinor, result.netMinor, result.balanceMinor, result.remainingMinor], [180000, 10000, 170000, 500000, 330000]);
});

test("integer minor units keep fractional discounts deterministic", () => {
  assert.deepEqual(calculateLine({ unitPriceMinor: 99, discountPercent: 15 }, 3), { grossMinor: 297, discountMinor: 45, netMinor: 252 });
  assert.equal(formatMoney(252, "ETB"), "ETB 2.52");
});

test("quantities reject zero, negatives, fractions, exponent text, and missing values", () => {
  for (const value of [0, -1, "", "1.5", "1e2", "text", null, undefined, Number.MAX_SAFE_INTEGER + 1]) assert.equal(parseQuantity(value), null);
  assert.equal(parseQuantity("2"), 2);
});

test("catalog name search, supplier/category filters, and net-price sorting compose", async () => {
  const products = await fixture().service.getProducts();
  assert.equal(filterProducts(products, { search: " ORGANIC " })[0].name, "Organic Fertilizer");
  assert.equal(filterProducts(products, { supplier: "demo-supplier-agri", category: "Seeds" }).length, 3);
  const sorted = filterProducts(products, { sort: "price-asc" });
  assert.equal(sorted[0].name, "Seed Starter Pack");
  assert.equal(filterProducts(products, { sort: "price-desc" })[0].name, "Garden Sprinkler Kit");
});

test("inactive and unverified supplier products are excluded and cannot be purchased", async () => {
  const f = fixture();
  await f.service.getProducts();
  const key = [...f.values.keys()][0];
  const data = JSON.parse(f.values.get(key));
  data.products[0].supplier.verified = false;
  data.products[1].active = false;
  f.storage.setItem(key, JSON.stringify(data));
  const service = f.provider();
  assert.equal((await service.getProducts()).length, 10);
  assert.equal(await service.getProduct("demo-product-fertilizer"), null);
  await assert.rejects(service.placeOrder({ voucherId: "DEMO-VCH-101", items: [{ productId: "demo-product-fertilizer", quantity: 1 }] }), /not verified/);
});

test("stock limits and out-of-stock items block placement", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  assert.match(validateOrder([{ productId: products[0].id, quantity: 51 }], products, vouchers[0])[products[0].id], /Only 50/);
  const empty = products.find((product) => product.stock === 0);
  assert.match(validateOrder([{ productId: empty.id, quantity: 1 }], products, vouchers[0])[empty.id], /out of stock/);
});

test("an excessive typed quantity does not crash the amount preview", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  const result = calculatePreview([{ productId: products[0].id, quantity: "999999999999999" }], products, vouchers[0]);
  assert.equal(result.lines[0].amountsValid, false);
  assert.equal(result.grossMinor, 0);
});

test("voucher selection, commitment, settlement, and expiry are validated", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  assert.match(validateOrder(draft().items, products, undefined).voucher, /Select/);
  for (const voucher of vouchers.slice(2)) assert.ok(validateOrder(draft().items, products, voucher, timestamp).voucher);
});

test("insufficient balance is rejected while an exact balance is accepted", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  assert.match(validateOrder(draft().items, products, vouchers[1]).voucher, /Insufficient/);
  assert.deepEqual(validateOrder(draft().items, products, { ...vouchers[0], balanceMinor: 170000 }), {});
});

test("unknown and duplicate products do not produce a valid order", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  assert.ok(validateOrder([{ productId: "missing", quantity: 1 }], products, vouchers[0]).missing);
  assert.ok(validateOrder([draft().items[0], draft().items[0]], products, vouchers[0])[draft().items[0].productId]);
});

test("currency mismatches are rejected without inventing conversion rules", async () => {
  const { products, vouchers } = await fixture().service.getPlacementData();
  assert.match(validateOrder(draft().items, products, { ...vouchers[0], currency: "USD" }).voucher, /same currency/);
});

test("placement commits a voucher and updates stock as one local operation", async () => {
  const f = fixture();
  const order = await f.service.placeOrder(draft());
  assert.equal(order.status, "PLACED");
  assert.equal(order.netMinor, 170000);
  assert.equal(order.items.length, 2);
  const data = await f.service.getPlacementData();
  assert.equal(data.products[0].stock, 48);
  assert.equal(data.products[1].stock, 99);
  assert.equal(data.vouchers[0].status, "COMMITTED_TO_ORDER");
  assert.equal(data.vouchers[0].balanceMinor, 330000);
  await assert.rejects(f.service.placeOrder(draft()), /locked/);
  assert.equal((await f.service.getOrders()).length, 5);
});

test("failed placement preserves products, vouchers, and order history", async () => {
  const service = fixture().service;
  await assert.rejects(service.placeOrder(draft("DEMO-VCH-102")), /Insufficient/);
  const data = await service.getPlacementData();
  assert.equal(data.products[0].stock, 50);
  assert.equal(data.vouchers[1].status, "ALLOCATED");
  assert.equal((await service.getOrders()).length, 4);
});

test("aborted placement has no local purchase side effects", async () => {
  const f = fixture();
  const service = f.provider("week3-owner", { delay: 30 });
  const controller = new AbortController();
  const pending = service.placeOrder(draft(), { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal((await service.getOrders()).length, 4);
  assert.equal((await service.getProducts())[0].stock, 50);
});

test("orders persist after reload and remain isolated to their owner", async () => {
  const f = fixture();
  const order = await f.service.placeOrder(draft());
  assert.equal((await f.provider().getOrder(order.id)).id, order.id);
  assert.equal(await f.provider("different-owner").getOrder(order.id), null);
  assert.ok((await f.provider("different-owner").getOrders()).every((entry) => entry.ownerId === "different-owner"));
});

test("demo snapshots cannot mutate stored prices or history", async () => {
  const service = fixture().service;
  const products = await service.getProducts();
  products[0].unitPriceMinor = 0;
  assert.equal((await service.getProducts())[0].unitPriceMinor, 50000);
  const orders = await service.getOrders();
  orders[0].status = "UNKNOWN";
  assert.equal((await service.getOrders())[0].status, "PLACED");
});

test("all required order enums are preserved in sample data", async () => {
  assert.deepEqual((await fixture().service.getOrders()).map((order) => order.status), ORDER_STATUSES);
});

test("unconfigured integration fails explicitly and never substitutes demo data", async () => {
  const service = createOrderingService("owner");
  await assert.rejects(service.getProducts(), /not connected/);
  const provider = { getProducts: async () => [] };
  assert.equal(createOrderingService("owner", { provider }), provider);
});

test("ordering domain and network errors use the existing clear UI error handling", () => {
  assert.equal(getBeneficiaryErrorMessage(new OrderingError("This supplier is no longer verified.")), "This supplier is no longer verified.");
  assert.match(getBeneficiaryErrorMessage({ request: {} }), /Cannot reach/);
});
