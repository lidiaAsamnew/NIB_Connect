/* Isolated Week 2 UI checks against the existing server. API fixtures below
 * exercise the pre-existing provisional contract; the demo itself uses no API.
 * No application server or backend is started or changed by this script. */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.NIB_PLAYWRIGHT_MODULE || "playwright");

const baseURL = process.env.NIB_UI_BASE_URL || "http://localhost:5173";
const output = path.resolve(__dirname, "../../docs/week2/screenshots/demo-preview");
const OWNER = { id: "preview-owner-one", fullName: "Lidia Asamnew", role: "WOMEN_STARTUP_OWNER", email: "lidia@example.com", phoneNumber: "+251900000000", isActive: true };
const PROFILE = { id: "connected-profile-fixture", businessName: "Connected Profile Fixture", sector: "Agriculture", region: "Addis Ababa" };
const results = [];

async function heading(page, title) {
  await page.getByRole("heading", { name: title, exact: true }).waitFor({ state: "visible" });
}

async function capture(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(output, name), fullPage: true, animations: "disabled" });
}

async function responsive(page, label) {
  const width = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
  assert.ok(width.content <= width.viewport + 1, `${label}: horizontal overflow`);
  const controls = await page.locator(".w2-page button, .w2-page input, .w2-page select, .w2-page textarea").evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { text: element.textContent.trim() || element.id, left: box.left, right: box.right, height: box.height, width: box.width };
  }));
  for (const control of controls.filter((control) => control.width > 0)) {
    assert.ok(control.left >= -1 && control.right <= width.viewport + 1, `${label}: offscreen ${control.text}`);
    assert.ok(control.height >= 43, `${label}: small touch target ${control.text}`);
  }
}

async function fill(page, name) {
  await page.locator("#businessName").fill(name);
  await page.locator("#sector").selectOption("Agriculture");
  await page.locator("#region").selectOption("Addis Ababa");
}

async function run() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.NIB_BROWSER_EXECUTABLE ? { executablePath: process.env.NIB_BROWSER_EXECUTABLE } : {}) });
  const context = await browser.newContext({ viewport: { width: 1366, height: 850 }, timezoneId: "Africa/Nairobi", reducedMotion: "reduce" });
  context.setDefaultTimeout(10000);
  const state = { user: { ...OWNER }, profile: { ...PROFILE }, status: 404, requests: [] };
  await context.route(/\/src\/services\/authService\.js(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/const USE_MOCK =[^;]+;/, "const USE_MOCK = false;");
    await route.fulfill({ response, body });
  });
  await context.route(/\/api\//, async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postData() ? request.postDataJSON() : null;
    state.requests.push({ pathname, method, body, authorization: request.headers().authorization });
    const respond = (data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data), headers: { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS" } });
    if (method === "OPTIONS") return respond({});
    if (pathname.endsWith("/health")) return respond({ success: true, message: "Week 2 UI fixture" });
    if (pathname.endsWith("/auth/login")) return respond({ success: true, data: { accessToken: "preview-fixture-token", user: state.user } });
    if (pathname.endsWith("/users/me")) return respond({ success: true, data: { user: state.user } });
    if (pathname.endsWith("/startup/profile")) {
      if (state.status !== 200) return respond({ success: false, message: "Profile service is unavailable." }, state.status);
      if (method !== "GET") state.profile = { ...state.profile, ...body };
      return respond({ success: true, data: state.profile });
    }
    if (pathname.endsWith("/vouchers/me")) return respond({ success: true, data: [] });
    return respond({ success: false, message: "Unexpected Week 2 request" }, 501);
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    await page.goto(`${baseURL}/startup/profile`);
    await heading(page, "Login");
    await page.locator("#identifier").fill(OWNER.email);
    await page.locator("#password").fill("PreviewPassword123");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await heading(page, "Could not load your startup profile");
    assert.equal(await page.getByText("Demo preview", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "Try demo data", exact: true }).click();
    await heading(page, "Create Your Startup Profile");
    const requestsBeforeDemo = state.requests.filter((request) => /\/startup\/profile$|\/vouchers\/me$/.test(request.pathname)).length;
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await page.getByText("Enter your business name.", { exact: true }).waitFor();
    assert.equal(await page.locator("#businessName").evaluate((element) => element === document.activeElement), true);
    await fill(page, "Sunrise Demo Growers");
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await heading(page, "My Startup Profile");
    await page.getByText("Startup profile created successfully.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    await page.locator("#businessName").fill("Unsaved change");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByText("Sunrise Demo Growers", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    await page.locator("#businessName").fill("Updated Demo Growers");
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await heading(page, "My Startup Profile");
    await page.reload();
    await page.getByText("Updated Demo Growers", { exact: true }).waitFor();
    assert.equal(await page.getByText("Demo preview", { exact: true }).isVisible(), true);
    results.push("Login, validation, create, cancel, edit, reload, and labelled sample mode");

    for (const width of [320, 390, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto(`${baseURL}/startup/profile`);
      await page.getByText("Updated Demo Growers", { exact: true }).waitFor();
      await responsive(page, `profile view ${width}`);
      if ([390, 768, 1366].includes(width)) await capture(page, `profile-view-${width}.png`);
      await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
      await heading(page, "Edit Your Startup Profile");
      await responsive(page, `profile edit ${width}`);
      if ([390, 768, 1366].includes(width)) await capture(page, `profile-edit-${width}.png`);
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.goto(`${baseURL}/vouchers`);
      await page.getByRole("article", { name: "Voucher DEMO-VCH-001", exact: true }).waitFor();
      assert.equal(await page.locator(".w2-voucher-card").count(), 4);
      assert.equal(await page.locator(".w2-voucher-card--expired").count(), 1);
      await responsive(page, `vouchers ${width}`);
      if ([390, 768, 1366].includes(width)) await capture(page, `vouchers-${width}.png`);
      await page.getByRole("button", { name: "View Details", exact: true }).first().click();
      await page.getByRole("heading", { name: "Voucher details", exact: true }).first().waitFor();
      await responsive(page, `voucher details ${width}`);
    }
    assert.equal(state.requests.filter((request) => /\/startup\/profile$|\/vouchers\/me$/.test(request.pathname)).length, requestsBeforeDemo);
    results.push("All voucher rules and usable controls at 320, 390, 768, 1024, and 1366 pixels; no demo API calls");

    await page.goto(`${baseURL}/startup/profile`);
    await page.getByRole("button", { name: "Reset demo", exact: true }).click();
    await heading(page, "Create Your Startup Profile");
    await capture(page, "profile-create-1366.png");
    await page.getByRole("button", { name: "Use connected data", exact: true }).click();
    await heading(page, "Could not load your startup profile");
    state.status = 200;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByText(PROFILE.businessName, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    await fill(page, "Updated Connected Fixture");
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await page.getByText("Updated Connected Fixture", { exact: true }).waitFor();
    const patch = state.requests.find((request) => request.method === "PATCH");
    assert.deepEqual(patch.body, { businessName: "Updated Connected Fixture", sector: "Agriculture", region: "Addis Ababa" });
    assert.equal(patch.authorization, "Bearer preview-fixture-token");
    results.push("Reset and switching back preserve existing authenticated API behavior and retry");

    await page.getByRole("button", { name: "Try demo data", exact: true }).click();
    await heading(page, "Create Your Startup Profile");
    await fill(page, "First Owner Demo");
    await page.getByRole("button", { name: "Save Profile", exact: true }).click();
    await page.getByText("First Owner Demo", { exact: true }).waitFor();
    state.user = { ...OWNER, id: "preview-owner-two", fullName: "Second Owner" };
    state.status = 404;
    await page.reload();
    await heading(page, "Could not load your startup profile");
    await page.getByRole("button", { name: "Try demo data", exact: true }).click();
    await heading(page, "Create Your Startup Profile");
    assert.equal(await page.locator("#businessName").inputValue(), "");
    results.push("Changing the signed-in owner isolates the preview mode and profile");

    await page.getByRole("button", { name: "Logout", exact: true }).click();
    for (const route of ["/startup/profile", "/vouchers", "/orders", "/dashboard"]) {
      await page.goto(`${baseURL}${route}`);
      await heading(page, "Login");
    }
    state.user = { ...OWNER, role: "SUPPLIER" };
    await page.locator("#identifier").fill(OWNER.email);
    await page.locator("#password").fill("PreviewPassword123");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("heading", { name: /access restricted/i }).waitFor();
    results.push("All four private routes and wrong-role access remain protected");
    assert.deepEqual(pageErrors, []);
    await fs.writeFile(path.join(output, "verification.json"), JSON.stringify({ sampleData: true, checks: results, passed: true }, null, 2));
    for (const result of results) console.log(`PASS ${result}`);
  } catch (error) {
    await capture(page, "failure.png").catch(() => {});
    throw error;
  } finally {
    await context.close();
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
