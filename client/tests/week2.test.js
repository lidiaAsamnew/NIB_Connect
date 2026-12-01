import assert from "node:assert/strict";
import test from "node:test";
import { ContractResponseError, PROFILE_API_CONTRACT, createStartupProfilePayload, getBeneficiaryErrorMessage, parseStartupProfileResponse, parseVouchersResponse } from "../src/services/beneficiaryContract.js";
import { formatVoucherAmount, formatVoucherDate, getVoucherAvailability, validateStartupProfile } from "../src/utils/beneficiary.js";

// Contract fixtures are test data. They are never a production API fallback.
const profile = { id: "profile-fixture", businessName: "Sunrise Agro Products", sector: "Agriculture", region: "Addis Ababa", businessDescription: "Organic vegetables and fruit." };
const voucher = { id: "voucher-fixture", startupId: "startup-fixture", amount: "50000.00", status: "ALLOCATED", createdAt: "2026-11-14T10:00:00.000Z", expiresAt: "2027-01-14T10:00:00.000Z" };
const envelope = (data) => ({ success: true, data });
const now = Date.parse("2026-11-14T10:00:00.000Z");

test("required profile fields reject empty and whitespace-only values", () => {
  assert.deepEqual(Object.keys(validateStartupProfile({ businessName: "  ", sector: "", region: "" })), ["businessName", "sector", "region"]);
});

test("valid profile fields do not impose an undocumented sector/region allow-list", () => {
  assert.deepEqual(validateStartupProfile({ businessName: "Custom business", sector: "Creative industries", region: "Dire Dawa" }), {});
});

test("description validation supports the 500-character design limit when writable", () => {
  const values = { ...profile, description: "x".repeat(500) };
  assert.deepEqual(validateStartupProfile(values, true), {});
  assert.ok(validateStartupProfile({ ...values, description: "x".repeat(501) }, true).description);
});

test("request payload trims required values and excludes unconfirmed/extra fields", () => {
  assert.deepEqual(createStartupProfilePayload({ ...profile, businessName: " Sunrise Agro Products ", description: "Unconfirmed field", userId: "another-user", currency: "ETB" }), {
    businessName: "Sunrise Agro Products", sector: "Agriculture", region: "Addis Ababa",
  });
  assert.equal(PROFILE_API_CONTRACT.descriptionWritable, false);
});

test("confirmed description capability maps the UI field to businessDescription", () => {
  const payload = createStartupProfilePayload({ ...profile, description: " Organic products. " }, { ...PROFILE_API_CONTRACT, descriptionWritable: true });
  assert.equal(payload.businessDescription, "Organic products.");
  assert.equal(Object.hasOwn(payload, "description"), false);
});

test("null profile data means a new profile without inventing a default", () => {
  assert.equal(parseStartupProfileResponse(envelope(null)), null);
});

test("profile response maps the actual provisional description field", () => {
  assert.deepEqual(parseStartupProfileResponse(envelope(profile)), {
    id: profile.id, businessName: profile.businessName, sector: profile.sector, region: profile.region, description: profile.businessDescription,
  });
});

test("optional absent/null description is safe to display", () => {
  assert.equal(parseStartupProfileResponse(envelope({ ...profile, businessDescription: null })).description, "");
});

test("profile parser rejects malformed envelopes rather than treating them as empty", () => {
  for (const body of [undefined, {}, { data: null }, { success: true }, { success: true, data: {} }, { success: true, data: { ...profile, sector: null } }]) {
    assert.throws(() => parseStartupProfileResponse(body), ContractResponseError);
  }
});

test("an unsuccessful HTTP-200 envelope preserves the server error message", () => {
  assert.throws(() => parseStartupProfileResponse({ success: false, message: "Profile could not be saved", data: null }), /Profile could not be saved/);
});

test("empty vouchers must be an actual array", () => {
  assert.deepEqual(parseVouchersResponse(envelope([])), []);
  assert.throws(() => parseVouchersResponse(envelope(null)), ContractResponseError);
});

test("voucher dates map createdAt/expiresAt and no currency is invented", () => {
  const [mapped] = parseVouchersResponse(envelope([voucher]));
  assert.equal(mapped.allocationDate, voucher.createdAt);
  assert.equal(mapped.expiryDate, voucher.expiresAt);
  assert.equal(mapped.amount, "50000.00");
  assert.equal(Object.hasOwn(mapped, "currency"), false);
  assert.equal(Object.hasOwn(mapped, "allocatedAt"), false);
});

test("nullable or absent expiry stays absent and is never calculated", () => {
  for (const expiresAt of [null, undefined]) assert.equal(parseVouchersResponse(envelope([{ ...voucher, expiresAt }]))[0].expiryDate, null);
});

test("voucher parser rejects invalid dates, non-decimal amounts, and duplicate IDs", () => {
  for (const invalid of [{ ...voucher, createdAt: null }, { ...voucher, createdAt: "not-a-date" }, { ...voucher, expiresAt: "not-a-date" }, { ...voucher, amount: "" }, { ...voucher, amount: "5 ETB" }, { ...voucher, amount: null }]) {
    assert.throws(() => parseVouchersResponse(envelope([invalid])), ContractResponseError);
  }
  assert.throws(() => parseVouchersResponse(envelope([voucher, voucher])), ContractResponseError);
});

test("unknown statuses remain visible without being granted availability", () => {
  const [mapped] = parseVouchersResponse(envelope([{ ...voucher, status: "TEAM_ADDED_STATUS" }]));
  assert.equal(mapped.status, "TEAM_ADDED_STATUS");
  assert.equal(getVoucherAvailability(mapped.status, mapped.expiryDate, now).usable, false);
});

test("only allocated vouchers with no expiry or future expiry can be used", () => {
  assert.equal(getVoucherAvailability("ALLOCATED", null, now).usable, true);
  assert.equal(getVoucherAvailability("ALLOCATED", voucher.expiresAt, now).usable, true);
});

test("expiry is enforced at the exact timestamp", () => {
  assert.equal(getVoucherAvailability("ALLOCATED", new Date(now + 1).toISOString(), now).usable, true);
  const expired = getVoucherAvailability("ALLOCATED", new Date(now).toISOString(), now);
  assert.equal(expired.usable, false);
  assert.equal(expired.expired, true);
  assert.match(expired.message, /expired/);
});

test("committed and settled vouchers cannot be reused regardless of expiry", () => {
  for (const expiry of [null, voucher.expiresAt, new Date(now - 1).toISOString()]) {
    assert.equal(getVoucherAvailability("COMMITTED_TO_ORDER", expiry, now).usable, false);
    assert.match(getVoucherAvailability("COMMITTED_TO_ORDER", expiry, now).message, /locked to an order/);
    assert.equal(getVoucherAvailability("REDEEMED_AND_SETTLED", expiry, now).usable, false);
    assert.match(getVoucherAvailability("REDEEMED_AND_SETTLED", expiry, now).message, /settled/);
  }
});

test("an invalid expiry cannot make an allocated voucher usable", () => {
  assert.equal(getVoucherAvailability("ALLOCATED", "invalid-date", now).usable, false);
});

test("decimal voucher amounts display without an invented currency", () => {
  assert.equal(formatVoucherAmount("50000.00"), "50,000");
  assert.equal(formatVoucherAmount("1250.50"), "1,250.5");
  assert.equal(formatVoucherAmount(0), "0");
  for (const amount of [null, undefined, "", "   ", "invalid"]) assert.equal(formatVoucherAmount(amount), "Not provided");
});

test("missing dates are not replaced with today's date", () => {
  assert.equal(formatVoucherDate(null), "Not provided");
  assert.equal(formatVoucherDate("invalid"), "Not provided");
  assert.match(formatVoucherDate(voucher.createdAt), /14 Nov 2026/);
});

test("API errors distinguish unavailable endpoints, timeouts, and network failures", () => {
  assert.match(getBeneficiaryErrorMessage({ response: { status: 404 } }), /not available/);
  assert.match(getBeneficiaryErrorMessage({ code: "ECONNABORTED" }), /too long/);
  assert.match(getBeneficiaryErrorMessage({ request: {} }), /Cannot reach/);
  assert.equal(getBeneficiaryErrorMessage({ response: { status: 422, data: { message: "Region is required" } } }), "Region is required");
});
