import { getVoucherAvailability } from "./beneficiary.js";

export const ORDER_STATUSES = ["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE", "VERIFIED_AND_CLEARED"];

export class OrderingError extends Error {
  constructor(message) { super(message); this.name = "OrderingError"; }
}

export function parseQuantity(value) {
  if (!/^\d+$/.test(String(value))) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity > 0 ? quantity : null;
}

export function isCatalogProduct(product) {
  return product?.active === true && product.supplier?.verified === true && product.supplier.tier === 1;
}

export function calculateLine(product, quantity) {
  const grossMinor = product.unitPriceMinor * quantity;
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0 || !Number.isFinite(product.discountPercent) || product.discountPercent < 0 || product.discountPercent > 100) {
    throw new OrderingError("This product's price cannot be verified. Please remove it and try again.");
  }
  const discountMinor = Math.round(grossMinor * product.discountPercent / 100);
  return { grossMinor, discountMinor, netMinor: grossMinor - discountMinor };
}

export function calculatePreview(items, products, voucher) {
  const lines = items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    const quantity = parseQuantity(item.quantity);
    const amountsValid = Boolean(product && quantity && quantity <= product.stock && isCatalogProduct(product));
    return { ...item, product, quantity, amountsValid, ...(amountsValid ? calculateLine(product, quantity) : { grossMinor: 0, discountMinor: 0, netMinor: 0 }) };
  });
  const grossMinor = lines.reduce((total, line) => total + line.grossMinor, 0);
  const discountMinor = lines.reduce((total, line) => total + line.discountMinor, 0);
  const netMinor = grossMinor - discountMinor;
  if (!Number.isSafeInteger(grossMinor)) throw new OrderingError("The order total is too large. Reduce the quantities and try again.");
  return { lines, grossMinor, discountMinor, netMinor, balanceMinor: voucher?.balanceMinor ?? null, remainingMinor: voucher ? voucher.balanceMinor - netMinor : null };
}

export function validateOrder(items, products, voucher, now = Date.now()) {
  const errors = {};
  if (!items.length) errors.items = "Add at least one product to your order.";
  const seen = new Set();
  for (const item of items) {
    const product = products.find((entry) => entry.id === item.productId);
    const quantity = parseQuantity(item.quantity);
    if (seen.has(item.productId)) errors[item.productId] = "This product is repeated. Remove the duplicate item.";
    else if (!product || !product.active) errors[item.productId] = "This product is no longer available. Remove it from your order.";
    else if (!product.supplier?.verified || product.supplier.tier !== 1) errors[item.productId] = "This supplier is not verified for voucher purchases. Remove this item.";
    else if (!quantity) errors[item.productId] = "Enter a whole-number quantity of at least 1.";
    else if (quantity > product.stock) errors[item.productId] = product.stock === 0 ? "This product is out of stock. Remove it from your order." : `Only ${product.stock} units are available.`;
    seen.add(item.productId);
  }
  if (!voucher) errors.voucher = "Select an available voucher.";
  else if (!getVoucherAvailability(voucher.status, voucher.expiryDate, now).usable) errors.voucher = getVoucherAvailability(voucher.status, voucher.expiryDate, now).message;
  else if (!Number.isSafeInteger(voucher.balanceMinor) || voucher.balanceMinor < 0) errors.voucher = "This voucher balance cannot be verified. Choose another voucher.";
  else if (items.some((item) => products.find((product) => product.id === item.productId)?.currency !== voucher.currency)) errors.voucher = "The products and voucher must use the same currency.";
  if (!Object.keys(errors).length) {
    try {
      if (calculatePreview(items, products, voucher).remainingMinor < 0) errors.voucher = "Insufficient voucher balance. Reduce your quantities or choose another voucher.";
    } catch (error) { errors.items = error.message; }
  }
  return errors;
}

export function filterProducts(products, { search = "", supplier = "", category = "", sort = "featured" } = {}) {
  const needle = search.trim().toLocaleLowerCase();
  const matches = products.filter((product) => isCatalogProduct(product) && product.name.toLocaleLowerCase().includes(needle) && (!supplier || product.supplier.id === supplier) && (!category || product.category === category));
  if (sort === "price-asc" || sort === "price-desc") matches.sort((left, right) => (calculateLine(left, 1).netMinor - calculateLine(right, 1).netMinor) * (sort === "price-asc" ? 1 : -1));
  return matches;
}

export function formatMoney(minor, currency) {
  if (!Number.isSafeInteger(minor)) return "—";
  const amount = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(Math.abs(minor) / 100);
  return `${minor < 0 ? "−" : ""}${currency ? `${currency} ` : ""}${amount}`;
}

export function orderSuppliers(order) {
  return [...new Map(order.items.map((item) => [item.supplier.id, item.supplier])).values()];
}

export function formatOrderDate(value, includeTime = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Not provided";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...(includeTime ? { hour: "numeric", minute: "2-digit" } : {}) }).format(new Date(value));
}
