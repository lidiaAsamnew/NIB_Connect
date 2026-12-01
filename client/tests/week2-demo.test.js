import assert from "node:assert/strict";
import test from "node:test";
import { createDemoBeneficiaryService } from "../src/services/beneficiaryDemoService.js";
import { getVoucherAvailability } from "../src/utils/beneficiary.js";

const values = { businessName: " Sunrise Agro Products ", sector: "Agriculture", region: "Addis Ababa" };
const timestamp = Date.parse("2026-11-15T10:00:00Z");
const store = new Map();
const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
const service = (owner, options = {}) => createDemoBeneficiaryService(owner, { storage, delay: 0, now: () => timestamp, ...options });

test("demo starts with a new profile and all four voucher business-rule examples", async () => {
  const preview = service("demo-rule-test");
  assert.equal(await preview.getStartupProfile(), null);
  const vouchers = await preview.getMyVouchers();
  assert.deepEqual(vouchers.map((voucher) => getVoucherAvailability(voucher.status, voucher.expiryDate, timestamp).usable), [true, false, false, false]);
  assert.equal(vouchers[2].amount, "12000.50");
  assert.ok(vouchers.every((voucher) => voucher.id.startsWith("DEMO-")));
});

test("demo profile creation and updates persist while excluding unrelated input fields", async () => {
  const preview = service("demo-save-test");
  const created = await preview.createStartupProfile({ ...values, userId: "another-user", description: "Unconfirmed field" });
  assert.equal(created.businessName, "Sunrise Agro Products");
  assert.equal(created.description, "");
  assert.equal(Object.hasOwn(created, "userId"), false);
  const updated = await preview.updateStartupProfile({ ...values, businessName: "Sunrise Growers" });
  assert.equal(updated.id, created.id);
  assert.equal((await service("demo-save-test").getStartupProfile()).businessName, "Sunrise Growers");
  assert.ok([...store.values()].some((serialized) => serialized.includes("Sunrise Growers")));
});

test("demo data is isolated between signed-in owners", async () => {
  const first = service("demo-owner-one");
  const second = service("demo-owner-two");
  await first.createStartupProfile(values);
  assert.equal(await second.getStartupProfile(), null);
  second.reset();
  assert.equal((await first.getStartupProfile()).businessName, "Sunrise Agro Products");
});

test("aborting a demo save leaves the stored profile unchanged", async () => {
  const preview = service("demo-abort-test", { delay: 50 });
  const controller = new AbortController();
  const save = preview.createStartupProfile(values, { signal: controller.signal });
  controller.abort();
  await assert.rejects(save, { name: "AbortError" });
  assert.equal(await preview.getStartupProfile(), null);
});

test("demo responses cannot mutate stored vouchers or profiles", async () => {
  const preview = service("demo-snapshot-test");
  const created = await preview.createStartupProfile(values);
  created.businessName = "Changed outside the service";
  const vouchers = await preview.getMyVouchers();
  vouchers[0].status = "REDEEMED_AND_SETTLED";
  assert.equal((await preview.getStartupProfile()).businessName, "Sunrise Agro Products");
  assert.equal((await preview.getMyVouchers())[0].status, "ALLOCATED");
});

test("reset returns only the current owner's demo to its creation state", async () => {
  const preview = service("demo-reset-test");
  await preview.createStartupProfile(values);
  preview.reset();
  assert.equal(await preview.getStartupProfile(), null);
  assert.equal((await preview.getMyVouchers()).length, 4);
});

test("preview continues in memory when browser storage is blocked", async () => {
  const blocked = { getItem: () => { throw new Error("Blocked"); }, setItem: () => { throw new Error("Blocked"); } };
  const preview = service("demo-storage-test", { storage: blocked });
  await preview.createStartupProfile(values);
  assert.equal((await preview.getStartupProfile()).businessName, "Sunrise Agro Products");
  preview.reset();
  assert.equal(await preview.getStartupProfile(), null);
});

test("demo service rejects invalid or conflicting saves", async () => {
  const preview = service("demo-validation-test");
  await assert.rejects(preview.createStartupProfile({ ...values, businessName: " " }), /required/);
  await assert.rejects(preview.updateStartupProfile(values), /Reload/);
  await preview.createStartupProfile(values);
  await assert.rejects(preview.createStartupProfile(values), /Reload/);
});
