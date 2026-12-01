/*
 * Week 2 browser checks against an ALREADY RUNNING frontend.
 * No frontend or backend server is started here. Every /api request is
 * intercepted in isolated contexts using the user's provisional contracts.
 * Screenshots are contract-fixture evidence, not live-backend evidence.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.NIB_PLAYWRIGHT_MODULE || "playwright");

const baseURL = process.env.NIB_UI_BASE_URL || "http://localhost:5173";
const output = path.resolve(__dirname, "../../docs/week2/screenshots/contract-fixtures");
const TOKEN = "week2-contract-fixture-token";
const OWNER = { id: "owner-fixture", fullName: "Lidia Asamnew", email: "lidia-fixture@example.com", phoneNumber: "+251900000000", role: "WOMEN_STARTUP_OWNER", isActive: true };
const PROFILE = { id: "profile-fixture", businessName: "Sunrise Agro Products", sector: "Agriculture", region: "Addis Ababa", businessDescription: "We produce organic vegetables and fruits to support healthy living." };
const VOUCHER = { id: "VCH-001", startupId: "profile-fixture", amount: "50000.00", status: "ALLOCATED", createdAt: "2026-11-14T10:00:00.000Z", expiresAt: "2027-01-14T10:00:00.000Z" };
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const results = [];
let browser;

async function visible(locator) {
  await locator.waitFor({ state: "visible", timeout: 10000 });
  assert.equal(await locator.isVisible(), true);
}

async function heading(page, name) {
  await visible(page.getByRole("heading", { name, exact: true }));
}

async function screenshot(page, filename) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(output, filename), fullPage: true, animations: "disabled" });
}

async function noOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({ width: window.innerWidth, content: document.documentElement.scrollWidth }));
  assert.ok(dimensions.content <= dimensions.width + 1, `${label}: horizontal overflow (${dimensions.content} > ${dimensions.width})`);
  const controls = await page.locator(".w2-page input, .w2-page select, .w2-page textarea, .w2-page button").evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { label: element.id || element.textContent.trim(), left: box.left, right: box.right, width: box.width, height: box.height };
  }));
  for (const control of controls.filter((control) => control.width > 0)) {
    assert.ok(control.left >= -1 && control.right <= dimensions.width + 1, `${label}: offscreen control ${control.label}`);
    assert.ok(control.height >= 43, `${label}: small touch target ${control.label}`);
  }
}

async function session(options = {}) {
  const state = { user: { ...OWNER }, profile: null, vouchers: [{ ...VOUCHER }], profileError: 0, voucherError: 0, saveError: 0, profileDelay: 0, saveDelay: 0, voucherDelay: 0, requests: [], ...options };
  const context = await browser.newContext({ viewport: options.viewport || { width: 1366, height: 850 }, timezoneId: "Africa/Nairobi", reducedMotion: "reduce" });
  context.setDefaultTimeout(10000);
  if (options.authenticated !== false) {
    await context.addInitScript((token) => {
      if (!sessionStorage.getItem("week2_fixture_seeded")) {
        localStorage.setItem("nib_access_token", token);
        sessionStorage.setItem("week2_fixture_seeded", "true");
      }
    }, TOKEN);
  }

  // Exercise real login/getMe parsing without changing the user's mock-auth
  // setting, source code, or running server. This modification is test-only.
  await context.route(/\/src\/services\/authService\.js(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    assert.match(body, /const USE_MOCK =/);
    await route.fulfill({ response, body: body.replace(/const USE_MOCK =[^;]+;/, "const USE_MOCK = false;") });
  });
  if (options.descriptionWritable || options.missingProfileIs404) {
    await context.route(/\/src\/services\/beneficiaryContract\.js(?:\?.*)?$/, async (route) => {
      const response = await route.fetch();
      let body = await response.text();
      if (options.descriptionWritable) body = body.replace(/descriptionWritable: false/, "descriptionWritable: true");
      if (options.missingProfileIs404) body = body.replace(/missingProfileIs404: false/, "missingProfileIs404: true");
      await route.fulfill({ response, body });
    });
  }

  await context.route(/\/api\//, async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postData() ? request.postDataJSON() : null;
    state.requests.push({ pathname, method, body, authorization: request.headers().authorization });
    const fulfill = (data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data), headers: { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS" } });
    if (method === "OPTIONS") return fulfill({});
    if (pathname.endsWith("/health")) return fulfill({ success: true, message: "Contract fixture health" });
    if (pathname.endsWith("/auth/login")) return fulfill({ success: true, data: { accessToken: TOKEN, user: state.user } });
    if (pathname.endsWith("/users/me")) return fulfill({ success: true, data: { user: state.user } });
    if (pathname.endsWith("/startup/profile")) {
      if (method === "GET") {
        await sleep(state.profileDelay);
        if (state.profileError) return fulfill({ success: false, message: state.profileError === 404 ? "Profile service not found" : "Profile request failed" }, state.profileError);
        return fulfill(state.profileRaw || { success: true, data: state.profile });
      }
      await sleep(state.saveDelay);
      if (state.saveError) return fulfill({ success: false, message: "That business name is already registered." }, state.saveError);
      state.profile = { ...(state.profile || { id: "created-profile-fixture" }), ...body };
      return fulfill({ success: true, data: state.profile }, method === "POST" ? 201 : 200);
    }
    if (pathname.endsWith("/vouchers/me")) {
      await sleep(state.voucherDelay);
      if (state.voucherError) return fulfill({ success: false, message: "Voucher request failed" }, state.voucherError);
      return fulfill(state.voucherRaw || { success: true, data: state.vouchers });
    }
    return fulfill({ success: false, message: "Unexpected test API endpoint" }, 501);
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  return { context, page, state, pageErrors };
}

async function scenario(name, options, run) {
  if (process.env.NIB_BROWSER_TEST_MATCH && !name.includes(process.env.NIB_BROWSER_TEST_MATCH)) return;
  const fixture = await session(options);
  try {
    await run(fixture);
    assert.deepEqual(fixture.pageErrors, [], "Uncaught browser errors");
    results.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, passed: false, error: error.message });
    console.error(`FAIL ${name}: ${error.message}`);
    console.error(JSON.stringify(await fixture.page.evaluate(() => ({ url: location.href, navigation: history.state })).catch(() => ({}))));
    await screenshot(fixture.page, `failure-${results.length}.png`).catch(() => {});
  } finally {
    await fixture.context.close();
  }
}

async function fillProfile(page, name = PROFILE.businessName) {
  await page.getByLabel("Business Name", { exact: false }).fill(name);
  await page.getByLabel("Sector", { exact: false }).selectOption("Agriculture");
  await page.getByLabel("Region", { exact: false }).selectOption("Addis Ababa");
}

async function run() {
  await fs.mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true, ...(process.env.NIB_BROWSER_EXECUTABLE ? { executablePath: process.env.NIB_BROWSER_EXECUTABLE } : {}) });

  await scenario("login, create, edit, and reload profile with exact authenticated API payloads", { authenticated: false, saveDelay: 450 }, async ({ page, state }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await heading(page, "Login");
    assert.match(page.url(), /\/login$/);
    await screenshot(page, "protected-route-login-redirect.png");
    await page.getByLabel("Email or Phone Number", { exact: false }).fill(OWNER.email);
    await page.locator("#password").fill("FixturePassword123");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await heading(page, "Create Your Startup Profile");
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await visible(page.getByText("Enter your business name.", { exact: true }));
    assert.equal(await page.locator("#businessName").evaluate((element) => element === document.activeElement), true);
    assert.equal(state.requests.filter((request) => request.method === "POST" && request.pathname.endsWith("/startup/profile")).length, 0);
    await fillProfile(page);
    assert.equal(await page.locator("#description").isDisabled(), true);
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Saving…", exact: true }).isDisabled(), true);
    await heading(page, "My Startup Profile");
    await visible(page.getByText("Startup profile created successfully.", { exact: true }));
    const create = state.requests.find((request) => request.method === "POST" && request.pathname.endsWith("/startup/profile"));
    assert.deepEqual(create.body, { businessName: PROFILE.businessName, sector: "Agriculture", region: "Addis Ababa" });
    assert.equal(create.authorization, `Bearer ${TOKEN}`);
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    await page.locator("#businessName").fill("Sunrise Agro Cooperative");
    await page.locator("#region").selectOption("Oromia");
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await heading(page, "My Startup Profile");
    await visible(page.getByText("Startup profile updated successfully.", { exact: true }));
    const update = state.requests.find((request) => request.method === "PATCH");
    assert.deepEqual(update.body, { businessName: "Sunrise Agro Cooperative", sector: "Agriculture", region: "Oromia" });
    assert.equal(update.authorization, `Bearer ${TOKEN}`);
    await page.reload();
    await heading(page, "My Startup Profile");
    assert.match(await page.locator(".w2-profile-facts").innerText(), /Sunrise Agro Cooperative/);
    assert.ok(state.requests.some((request) => request.pathname.endsWith("/users/me") && request.authorization === `Bearer ${TOKEN}`));
  });

  await scenario("profile view, backend description, custom sector/region, and cancel", { profile: { ...PROFILE, sector: "Creative industries", region: "Dire Dawa" } }, async ({ page, state }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await heading(page, "My Startup Profile");
    assert.match(await page.locator(".w2-profile-description").innerText(), /organic vegetables/);
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    assert.equal(await page.locator("#sector").inputValue(), "Creative industries");
    assert.equal(await page.locator("#region").inputValue(), "Dire Dawa");
    assert.equal(await page.locator("#description").inputValue(), PROFILE.businessDescription);
    await page.locator("#businessName").fill("Unsaved change");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await heading(page, "My Startup Profile");
    assert.match(await page.locator(".w2-profile-facts").innerText(), /Sunrise Agro Products/);
    assert.equal(state.requests.filter((request) => request.method === "PATCH").length, 0);
  });

  await scenario("profile loading, load error/retry, validation, save error, and recovery", { profileError: 500, profileDelay: 700 }, async ({ page, state }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await visible(page.getByRole("status", { name: "Loading startup profile" }));
    await heading(page, "Could not load your startup profile");
    state.profileError = 0;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await heading(page, "Create Your Startup Profile");
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await visible(page.getByText("Select your business sector.", { exact: true }));
    await visible(page.getByText("Select your business region.", { exact: true }));
    await fillProfile(page);
    state.saveError = 422;
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await visible(page.locator(".w2-form-error"));
    assert.equal(await page.locator("#businessName").inputValue(), PROFILE.businessName);
    assert.equal(await page.locator("#businessName").isEnabled(), true);
    await screenshot(page, "startup-profile-save-error.png");
    state.saveError = 0;
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await heading(page, "My Startup Profile");
  });

  await scenario("404 profile remains an error by default", { profileError: 404 }, async ({ page }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await heading(page, "Could not load your startup profile");
    assert.equal(await page.locator("#businessName").count(), 0);
  });

  await scenario("central capability flags support confirmed description and 404 no-profile", { profileError: 404, missingProfileIs404: true, descriptionWritable: true }, async ({ page, state }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await heading(page, "Create Your Startup Profile");
    await fillProfile(page);
    await page.locator("#description").fill("Organic products.");
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await heading(page, "My Startup Profile");
    assert.equal(state.requests.find((request) => request.method === "POST").body.businessDescription, "Organic products.");
  });

  await scenario("voucher status badges, decimal amount, provided dates, expiry, and details", { vouchers: [VOUCHER, { ...VOUCHER, id: "VCH-COMMITTED", status: "COMMITTED_TO_ORDER", expiresAt: null }, { ...VOUCHER, id: "VCH-SETTLED", status: "REDEEMED_AND_SETTLED", expiresAt: null }, { ...VOUCHER, id: "VCH-EXPIRED", expiresAt: "2025-01-14T10:00:00.000Z" }, { ...VOUCHER, id: "VCH-UNKNOWN", status: "TEAM_ADDED_STATUS" }] }, async ({ page, state }) => {
    await page.goto(`${baseURL}/vouchers`);
    await visible(page.locator(".w2-voucher-card").first());
    assert.equal(await page.locator(".w2-voucher-card").count(), 5);
    assert.deepEqual(await page.locator(".w2-summary-number").allTextContents(), ["2", "1", "1"]);
    assert.match(await page.getByRole("article", { name: "Voucher VCH-COMMITTED", exact: true }).innerText(), /locked to an order/);
    assert.match(await page.getByRole("article", { name: "Voucher VCH-SETTLED", exact: true }).innerText(), /settled and cannot be used again/);
    assert.match(await page.getByRole("article", { name: "Voucher VCH-EXPIRED", exact: true }).innerText(), /has expired/);
    assert.match(await page.getByRole("article", { name: "Voucher VCH-UNKNOWN", exact: true }).innerText(), /not available for new orders/);
    const allocated = page.getByRole("article", { name: "Voucher VCH-001", exact: true });
    assert.match(await allocated.innerText(), /50,000/);
    assert.match(await allocated.innerText(), /14 Nov 2026/);
    assert.match(await allocated.innerText(), /14 Jan 2027/);
    assert.doesNotMatch(await page.locator(".w2-voucher-list").innerText(), /ETB|USD/);
    assert.doesNotMatch(await page.getByRole("article", { name: "Voucher VCH-COMMITTED", exact: true }).innerText(), /Expires:/);
    const details = allocated.getByRole("button", { name: "View Details", exact: true });
    await details.focus();
    await page.keyboard.press("Enter");
    await visible(allocated.getByRole("heading", { name: "Voucher details", exact: true }));
    await allocated.getByRole("button", { name: "Hide Details", exact: true }).click();
    assert.equal(state.requests.find((request) => request.pathname.endsWith("/vouchers/me")).authorization, `Bearer ${TOKEN}`);
    await noOverflow(page, "all voucher states");
    await screenshot(page, "vouchers-all-business-rules.png");
  });

  await scenario("voucher empty state and actual zero counts", { vouchers: [] }, async ({ page }) => {
    await page.goto(`${baseURL}/vouchers`);
    await heading(page, "No vouchers yet");
    assert.equal(await page.locator(".w2-voucher-card").count(), 0);
    assert.deepEqual(await page.locator(".w2-summary-number").allTextContents(), ["0", "0", "0"]);
    await visible(page.getByText(/No voucher has been allocated to your startup yet/));
    await screenshot(page, "vouchers-empty.png");
  });

  await scenario("an allocated voucher expires while the dashboard stays open", { vouchers: [{ ...VOUCHER, expiresAt: new Date(Date.now() + 2500).toISOString() }] }, async ({ page }) => {
    await page.goto(`${baseURL}/vouchers`);
    await visible(page.locator(".w2-voucher-card"));
    await visible(page.locator(".w2-availability").filter({ hasText: "This voucher has expired and cannot be used for new orders." }));
    assert.equal(await page.locator(".w2-expired-badge").count(), 1);
  });

  await scenario("an aborted profile request cannot expire the next page's session", { profileError: 401, profileDelay: 1200 }, async ({ page }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await visible(page.getByRole("status", { name: "Loading startup profile" }));
    await page.getByRole("link", { name: "Vouchers", exact: true }).click();
    await visible(page.locator(".w2-voucher-card"));
    await sleep(1400);
    assert.match(page.url(), /\/vouchers$/);
    assert.equal(await page.evaluate(() => localStorage.getItem("nib_access_token")), TOKEN);
  });

  await scenario("voucher loading, error/retry, and malformed response never becomes empty", { voucherError: 500, voucherDelay: 650 }, async ({ page, state }) => {
    await page.goto(`${baseURL}/vouchers`);
    await visible(page.getByRole("status", { name: "Loading vouchers" }));
    await heading(page, "Could not load your vouchers");
    state.voucherError = 0;
    state.voucherRaw = { success: true, data: {} };
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await heading(page, "Could not load your vouchers");
    assert.equal(await page.getByRole("heading", { name: "No vouchers yet", exact: true }).count(), 0);
    state.voucherRaw = null;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await visible(page.locator(".w2-voucher-card"));
  });

  await scenario("401 clears the session, shows expiry notice, and returns after login", { voucherError: 401 }, async ({ page, state }) => {
    await page.goto(`${baseURL}/vouchers`);
    await heading(page, "Login");
    assert.equal(await page.evaluate(() => localStorage.getItem("nib_access_token")), null);
    await visible(page.getByText("Your session expired. Please login again.", { exact: true }));
    state.voucherError = 0;
    await page.getByLabel("Email or Phone Number", { exact: false }).fill(OWNER.email);
    await page.locator("#password").fill("FixturePassword123");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await visible(page.locator(".w2-voucher-card"));
    assert.match(page.url(), /\/vouchers$/);
  });

  await scenario("403 API response shows the restricted page", { profileError: 403 }, async ({ page }) => {
    await page.goto(`${baseURL}/startup/profile`);
    await heading(page, "Access Restricted");
    assert.equal(await page.locator("#businessName").count(), 0);
    await page.getByRole("link", { name: "Go to Login", exact: true }).click();
    await heading(page, "Login");
    assert.equal(await page.evaluate(() => localStorage.getItem("nib_access_token")), null);
  });

  await scenario("non-owner role is blocked on all four private routes before module APIs", { user: { ...OWNER, role: "ADMIN" } }, async ({ page, state }) => {
    for (const route of ["/startup/profile", "/vouchers", "/orders", "/dashboard"]) {
      await page.goto(`${baseURL}${route}`);
      await heading(page, "Access Restricted");
    }
    assert.equal(state.requests.filter((request) => request.pathname.endsWith("/startup/profile") || request.pathname.endsWith("/vouchers/me")).length, 0);
    await screenshot(page, "protected-route-access-restricted-desktop.png");
    await page.setViewportSize({ width: 390, height: 844 });
    await noOverflow(page, "restricted mobile");
    await screenshot(page, "protected-route-access-restricted-mobile.png");
  });

  await scenario("unauthenticated users are redirected on all four private routes", { authenticated: false }, async ({ page, state }) => {
    for (const route of ["/startup/profile", "/vouchers", "/orders", "/dashboard"]) {
      await page.goto(`${baseURL}${route}`);
      await heading(page, "Login");
      assert.match(page.url(), /\/login$/);
    }
    assert.equal(state.requests.filter((request) => !request.pathname.endsWith("/health")).length, 0);
  });

  await scenario("existing Week 1 public pages and protected placeholders remain intact", {}, async ({ page }) => {
    for (const route of ["/", "/login", "/register"]) {
      await page.goto(`${baseURL}${route}`);
      await visible(page.locator("h1:visible").first());
    }
    await page.goto(`${baseURL}/dashboard`);
    await visible(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }));
    await page.goto(`${baseURL}/orders`);
    await heading(page, "My Orders");
    await page.goto(`${baseURL}/products`);
    await heading(page, "Products");
  });

  for (const width of [320, 390, 768, 1024, 1366]) {
    await scenario(`responsive create/view/edit/vouchers and navigation at ${width}px`, { viewport: { width, height: width < 640 ? 844 : 850 } }, async ({ page, state }) => {
      const size = { 390: "mobile", 768: "tablet", 1366: "desktop" }[width];
      await page.goto(`${baseURL}/startup/profile`);
      await heading(page, "Create Your Startup Profile");
      await fillProfile(page);
      await noOverflow(page, `create ${width}`);
      if (size) await screenshot(page, `startup-profile-create-${size}.png`);
      state.profile = { ...PROFILE };
      await page.reload();
      await heading(page, "My Startup Profile");
      await noOverflow(page, `view ${width}`);
      if (size) await screenshot(page, `startup-profile-view-${size}.png`);
      await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
      await heading(page, "Edit Your Startup Profile");
      await noOverflow(page, `edit ${width}`);
      if (size) await screenshot(page, `startup-profile-edit-${size}.png`);
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.goto(`${baseURL}/vouchers`);
      await visible(page.locator(".w2-voucher-card"));
      await noOverflow(page, `vouchers ${width}`);
      if (size) await screenshot(page, `vouchers-${size}.png`);
      if (width < 1024) {
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await visible(page.getByRole("navigation", { name: "Main", exact: true }));
        await page.getByRole("link", { name: "Profile", exact: true }).click();
        await heading(page, "My Startup Profile");
        assert.equal(await page.locator("#side-nav").isVisible(), false);
      }
    });
  }

  await fs.writeFile(path.join(output, "browser-test-results.json"), JSON.stringify({ baseURL, fixtureEvidence: true, serverStarted: false, results }, null, 2));
  console.log(`Browser checks: ${results.filter((result) => result.passed).length}/${results.length} passed.`);
  if (results.some((result) => !result.passed)) process.exitCode = 1;
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
});
