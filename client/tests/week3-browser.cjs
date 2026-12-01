/* Focused Week 3 checks using the already-running frontend. Ordering data comes
 * from its local demo provider. No backend services or application servers are
 * started here. Existing auth is isolated in each browser test context. */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.NIB_PLAYWRIGHT_MODULE || "playwright");
const baseURL = process.env.NIB_UI_BASE_URL || "http://localhost:5173";
const output = path.resolve(__dirname, "../../docs/week3/screenshots/demo-preview");
const results = [];
const PRODUCT = "demo-product-fertilizer";
let browser;

async function heading(page, name) { await page.getByRole("heading", { name, exact: true }).waitFor({ state: "visible" }); }
async function capture(page, name) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: path.join(output, name), fullPage: true, animations: "disabled" }); }
async function responsive(page, label) {
  const size = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
  assert.ok(size.content <= size.viewport + 1, `${label}: horizontal overflow ${size.content} > ${size.viewport}`);
  const controls = await page.locator(".commerce-page button, .commerce-page input, .commerce-page select, .commerce-page a").evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { label: element.textContent.trim() || element.id, left: box.left, right: box.right, width: box.width, height: box.height };
  }));
  for (const control of controls.filter((control) => control.width > 0)) {
    assert.ok(control.left >= -1 && control.right <= size.viewport + 1, `${label}: offscreen ${control.label}`);
    assert.ok(control.height >= 43, `${label}: small touch target ${control.label}`);
  }
}

async function session({ loggedIn = true, modify = null, wrongRole = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 850 }, timezoneId: "Africa/Nairobi", reducedMotion: "reduce" });
  context.setDefaultTimeout(10000);
  if (loggedIn) await context.addInitScript(() => localStorage.setItem("nib_access_token", "mock-token"));
  await context.route(/\/src\/services\/authService\.js(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    let body = (await response.text()).replace(/const USE_MOCK =[^;]+;/, "const USE_MOCK = true;");
    if (wrongRole) body = body.replace('role: "WOMEN_STARTUP_OWNER"', 'role: "SUPPLIER"');
    await route.fulfill({ response, body });
  });
  const requests = [];
  await context.route(/\/api\//, async (route) => {
    requests.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status: route.request().url().endsWith("/health") ? 200 : 501, contentType: "application/json", body: JSON.stringify({ success: true, message: "Isolated frontend check" }), headers: { "Access-Control-Allow-Origin": baseURL } });
  });
  await context.route(/\/src\/services\/orderingDemoService\.js(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    let body = (await response.text()).replace("delay = 180", "delay = 450");
    if (modify) body = modify(body);
    await route.fulfill({ response, body });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, requests, errors };
}

async function add(page, id, quantity = "1") {
  await page.goto(`${baseURL}/products/${id}`);
  await page.getByRole("button", { name: "Add to Order", exact: true }).waitFor();
  await page.getByRole("spinbutton").fill(quantity);
  await page.getByRole("button", { name: "Add to Order", exact: true }).click();
  await heading(page, "Selected Products");
}

async function mainFlow() {
  const { context, page, requests, errors } = await session({ loggedIn: false });
  try {
    await page.goto(`${baseURL}/products`);
    await heading(page, "Login");
    await page.locator("#identifier").fill("demo@example.com");
    await page.locator("#password").fill("DemoPassword123");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("article", { name: "Organic Fertilizer", exact: true }).waitFor();
    assert.equal(await page.locator(".commerce-product-card").count(), 4);
    await capture(page, "products-1366.png");
    await page.getByLabel("Search products", { exact: true }).fill("tomato");
    assert.equal(await page.locator(".commerce-product-card").count(), 1);
    await page.getByLabel("Search products", { exact: true }).fill("no-such-product");
    await heading(page, "No matching products");
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await page.getByLabel("Supplier", { exact: true }).selectOption("demo-supplier-agri");
    assert.equal(await page.locator(".commerce-product-card").count(), 3);
    await page.getByLabel("Category", { exact: true }).selectOption("Tools");
    await heading(page, "No matching products");
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await page.getByLabel("Sort by price", { exact: true }).selectOption("price-asc");
    assert.equal(await page.locator(".commerce-product-card h2").first().innerText(), "Seed Starter Pack");
    await page.getByLabel("Sort by price", { exact: true }).selectOption("featured");
    await page.getByRole("button", { name: "Product page 2", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Product page 2", exact: true }).getAttribute("aria-current"), "page");
    await page.getByRole("button", { name: "Product page 3", exact: true }).click();
    await page.getByRole("article", { name: "Pruning Tools", exact: true }).waitFor();
    results.push("Catalog search, supplier/category filtering, price sort, empty results, and pagination");

    await page.goto(`${baseURL}/products/${PRODUCT}`);
    await page.getByRole("button", { name: "Add to Order", exact: true }).waitFor();
    await page.getByRole("button", { name: "View garden photo", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "View garden photo", exact: true }).getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "View packaged fertilizer", exact: true }).click();
    await capture(page, "product-detail-1366.png");
    await page.getByRole("spinbutton").fill("2");
    await page.getByRole("button", { name: "Add to Order", exact: true }).click();
    await heading(page, "Selected Products");
    await add(page, "demo-product-seeds");
    await page.getByRole("button", { name: "Place Order", exact: true }).click();
    await page.getByText("Select an available voucher.", { exact: true }).waitFor();
    const quantity = page.getByRole("spinbutton", { name: "Quantity for Organic Fertilizer", exact: true });
    await quantity.fill("999999999999999");
    await page.getByRole("button", { name: "Place Order", exact: true }).click();
    await page.getByText("Only 50 units are available.", { exact: true }).waitFor();
    await quantity.fill("2");
    await page.getByLabel("Select Voucher", { exact: true }).selectOption("DEMO-VCH-102");
    await page.getByRole("button", { name: "Place Order", exact: true }).click();
    await page.getByText("Insufficient voucher balance. Reduce your quantities or choose another voucher.", { exact: true }).waitFor();
    await page.getByLabel("Select Voucher", { exact: true }).selectOption("DEMO-VCH-101");
    const totals = await page.locator(".commerce-order-summary").innerText();
    for (const value of ["ETB 1,800", "ETB 100", "ETB 1,700", "ETB 5,000", "ETB 3,300"]) assert.ok(totals.includes(value), `Missing preview amount ${value}`);
    await capture(page, "new-order-1366.png");
    await page.getByRole("button", { name: "Place Order", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Placing Order…", exact: true }).isDisabled(), true);
    await page.getByText("Order placed successfully. Your voucher has been committed to this order.", { exact: true }).waitFor();
    await heading(page, "Order Items");
    const placedId = new URL(page.url()).pathname.split("/").pop();
    await capture(page, "order-detail-1366.png");
    await page.goto(`${baseURL}/orders`);
    await page.getByRole("link", { name: placedId, exact: true }).waitFor();
    await capture(page, "my-orders-1366.png");
    for (const status of ["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE", "VERIFIED_AND_CLEARED"]) assert.ok(await page.locator(`span[title="${status}"]`).count());
    await page.getByLabel("Search orders", { exact: true }).fill(placedId);
    assert.equal(await page.locator(".commerce-orders-table tbody tr").count(), 1);
    await page.getByRole("link", { name: placedId, exact: true }).click();
    await page.reload();
    await heading(page, "Order Items");
    await page.getByText("DEMO-VCH-101", { exact: true }).waitFor();
    await page.goto(`${baseURL}/orders/new`);
    await heading(page, "Your order is empty");
    results.push("Product gallery, multiple items, quantity/funds validation, exact amount preview, placement, toast, committed voucher, and persisted order details");

    await add(page, PRODUCT);
    await add(page, "demo-product-seeds");
    await page.getByLabel("Select Voucher", { exact: true }).selectOption("DEMO-VCH-102");
    assert.equal(await page.locator('option[value="DEMO-VCH-101"]').isDisabled(), true);
    for (const width of [320, 390, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 850 });
      for (const [route, label, filename] of [["/products", "Our Products", "products"], [`/products/${PRODUCT}`, "Product Details", "product-detail"], ["/orders/new", "Place Your Order", "new-order"], ["/orders", "My Orders", "my-orders"], [`/orders/${placedId}`, "Order Details", "order-detail"]]) {
        await page.goto(`${baseURL}${route}`);
        await heading(page, label);
        if (route === "/products") await page.getByRole("article", { name: "Organic Fertilizer", exact: true }).waitFor();
        else if (route.startsWith("/products/")) await page.getByRole("button", { name: "Add to Order", exact: true }).waitFor();
        else if (route === "/orders/new") { await heading(page, "Selected Products"); await page.getByLabel("Select Voucher", { exact: true }).selectOption("DEMO-VCH-102"); }
        else if (route === "/orders") await page.getByRole("link", { name: placedId, exact: true }).waitFor();
        else await heading(page, "Order Items");
        await responsive(page, `${filename} at ${width}`);
        if ([390, 768].includes(width)) await capture(page, `${filename}-${width}.png`);
      }
    }
    assert.ok(requests.every((request) => request === "/api/health"), `Unexpected backend requests: ${requests.join(", ")}`);
    assert.deepEqual(errors, []);
    results.push("All five pages at 320, 390, 768, 1024, and 1366 pixels with usable controls and no ordering API calls");
  } finally { await context.close(); }
}

async function errorsAndProtection() {
  const failing = await session({ modify: (body) => body.replace("placeOrder: async (draft, { signal } = {}) => {", 'placeOrder: async (draft, { signal } = {}) => { if (!globalThis.week3FailureShown) { globalThis.week3FailureShown = true; const failure = new Error("Network failure"); failure.request = {}; throw failure; }') });
  try {
    await add(failing.page, PRODUCT);
    await failing.page.getByLabel("Select Voucher", { exact: true }).selectOption("DEMO-VCH-101");
    await failing.page.getByRole("button", { name: "Place Order", exact: true }).click();
    await failing.page.getByText(/Your selected products and quantities are preserved/).waitFor();
    assert.equal(await failing.page.getByRole("spinbutton").inputValue(), "1");
    await failing.page.getByRole("button", { name: "Place Order", exact: true }).click();
    await heading(failing.page, "Order Items");
    await failing.page.goto(`${baseURL}/products/not-a-product`);
    await heading(failing.page, "Product unavailable");
    await failing.page.goto(`${baseURL}/orders/not-my-order`);
    await heading(failing.page, "Order not found");
    assert.deepEqual(failing.errors, []);
    results.push("Network failure preserves the order for retry; missing products and orders have clear states");
  } finally { await failing.context.close(); }
  const loadError = await session({ modify: (body) => body.replace("getProducts: async ({ signal } = {}) => {", 'getProducts: async ({ signal } = {}) => { if (!globalThis.week3LoadFailed) { globalThis.week3LoadFailed = true; throw new OrderingError("Products could not be loaded. Try again."); }') });
  try {
    await loadError.page.goto(`${baseURL}/products`);
    await heading(loadError.page, "Could not load products");
    await loadError.page.getByRole("button", { name: "Try again", exact: true }).click();
    await loadError.page.getByRole("article", { name: "Organic Fertilizer", exact: true }).waitFor();
    assert.deepEqual(loadError.errors, []);
    results.push("Catalog load errors and retry use existing beneficiary error states");
  } finally { await loadError.context.close(); }
  const loggedOut = await session({ loggedIn: false });
  try {
    for (const route of ["/products", `/products/${PRODUCT}`, "/orders/new", "/orders", "/orders/ORD-DEMO-001"]) { await loggedOut.page.goto(`${baseURL}${route}`); await heading(loggedOut.page, "Login"); }
  } finally { await loggedOut.context.close(); }
  const wrongRole = await session({ wrongRole: true });
  try { await wrongRole.page.goto(`${baseURL}/products`); await wrongRole.page.getByRole("heading", { name: /access restricted/i }).waitFor(); }
  finally { await wrongRole.context.close(); }
  results.push("All five ordering routes require login and the startup-owner role");
}

async function run() {
  await fs.mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true, ...(process.env.NIB_BROWSER_EXECUTABLE ? { executablePath: process.env.NIB_BROWSER_EXECUTABLE } : {}) });
  try {
    await mainFlow();
    await errorsAndProtection();
    await fs.writeFile(path.join(output, "verification.json"), JSON.stringify({ demoData: true, passed: true, checks: results }, null, 2));
    for (const result of results) console.log(`PASS ${result}`);
  } finally { await browser.close(); }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
