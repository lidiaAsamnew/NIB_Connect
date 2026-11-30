// Student 3 unit tests: pure escrow logic, no database needed.
//   npm run test:escrow      (runs: tsx --test test/student3-escrow.test.js)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import { calculateOrderTotals } from "../src/utils/money.js";
import { generateOtp, hashOtp } from "../src/utils/otp.js";
import { generateWaybillCode } from "../src/utils/waybill.js";
import { generateReference } from "../src/utils/reference.js";
import { buildTimeline } from "../src/utils/lifecycle.js";
import { allowedTransitions, assertValidTransition } from "../src/utils/orderStateMachine.js";
import { executeNibLedgerClearing, maskAccountNumber } from "../src/services/nibLedgerService.js";

describe("money: calculateOrderTotals", () => {
  test("assignment example: 10% discount, 2x1000 + 4x500", () => {
    const t = calculateOrderTotals(
      [
        { unitPrice: "1000.00", quantity: 2 },
        { unitPrice: "500.00", quantity: 4 },
      ],
      "10.00"
    );
    assert.equal(t.grossAmount.toFixed(2), "4000.00");
    assert.equal(t.discountApplied.toFixed(2), "400.00");
    assert.equal(t.netAmountToPay.toFixed(2), "3600.00");
  });

  test("no floating point error (0.1 + 0.2 style amounts)", () => {
    const t = calculateOrderTotals(
      [
        { unitPrice: "0.10", quantity: 1 },
        { unitPrice: "0.20", quantity: 1 },
      ],
      "0"
    );
    assert.equal(t.grossAmount.toFixed(2), "0.30");
    assert.equal(t.netAmountToPay.toFixed(2), "0.30");
  });

  test("rounds to 2 decimals and gross = discount + net", () => {
    const t = calculateOrderTotals([{ unitPrice: "333.33", quantity: 3 }], "7.5");
    assert.equal(t.grossAmount.toFixed(2), "999.99");
    assert.equal(t.discountApplied.decimalPlaces() <= 2, true);
    assert.equal(t.discountApplied.plus(t.netAmountToPay).toFixed(2), t.grossAmount.toFixed(2));
  });

  test("0% discount pays the full amount", () => {
    const t = calculateOrderTotals([{ unitPrice: "750.00", quantity: 2 }], 0);
    assert.equal(t.discountApplied.toFixed(2), "0.00");
    assert.equal(t.netAmountToPay.toFixed(2), "1500.00");
  });
});

describe("OTP", () => {
  test("always 6 digits", () => {
    for (let i = 0; i < 2000; i++) assert.match(generateOtp(), /^\d{6}$/);
  });

  test("hash is SHA-256 hex of the OTP (matches the blueprint)", () => {
    const expected = crypto.createHash("sha256").update("123456").digest("hex");
    assert.equal(hashOtp("123456"), expected);
    assert.match(hashOtp("123456"), /^[0-9a-f]{64}$/);
  });

  test("hash never contains the plain OTP and differs per OTP", () => {
    assert.ok(!hashOtp("654321").includes("654321"));
    assert.notEqual(hashOtp("123456"), hashOtp("123457"));
  });
});

describe("order state machine", () => {
  const ALL = Object.keys(allowedTransitions);
  const ALLOWED = new Set([
    "PLACED>DISPATCHED_IN_TRANSIT",
    "PLACED>CANCELLED",
    "DISPATCHED_IN_TRANSIT>DELIVERED_PENDING_HANDSHAKE",
    "DISPATCHED_IN_TRANSIT>CANCELLED",
    "DELIVERED_PENDING_HANDSHAKE>VERIFIED_AND_CLEARED",
  ]);

  for (const from of ALL) {
    for (const to of ALL) {
      const ok = ALLOWED.has(`${from}>${to}`);
      test(`${from} -> ${to} is ${ok ? "allowed" : "blocked"}`, () => {
        if (ok) assert.doesNotThrow(() => assertValidTransition(from, to));
        else assert.throws(() => assertValidTransition(from, to), (e) => e.status === 409);
      });
    }
  }

  test("final states have no exits", () => {
    assert.deepEqual(allowedTransitions.VERIFIED_AND_CLEARED, []);
    assert.deepEqual(allowedTransitions.CANCELLED, []);
  });

  test("unknown status is rejected with 400", () => {
    assert.throws(() => assertValidTransition("LOST", "PLACED"), (e) => e.status === 400);
  });
});

describe("waybill and references", () => {
  test("waybill format WB-YYYYMMDD-XXXXXX with today's date", () => {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    assert.match(generateWaybillCode(), new RegExp(`^WB-${today}-[0-9A-F]{6}$`));
  });

  test("waybill codes are random (no repeats in 2000)", () => {
    const codes = new Set(Array.from({ length: 2000 }, generateWaybillCode));
    assert.ok(codes.size >= 1999); // 16.7M possibilities; the DB unique constraint + retry covers the rest
  });

  test("generateReference has the prefix and is unique", () => {
    const a = generateReference("ESC");
    assert.match(a, /^ESC-\d+-[0-9A-F]{8}$/);
    assert.notEqual(a, generateReference("ESC"));
  });
});

describe("mock NIB ledger", () => {
  test("succeeds and returns an NIB reference", async () => {
    const r = await executeNibLedgerClearing({
      destinationAccount: "1000123456789",
      clearingValueETB: "3600.00",
      referenceToken: crypto.randomUUID(),
    });
    assert.equal(r.success, true);
    assert.match(r.nibReferenceId, /^NIB-\d+-[0-9A-F]+$/);
    assert.equal(r.clearingValueETB, "3600.00");
  });

  test("idempotent: the same order never gets a second, different clearing", async () => {
    const referenceToken = crypto.randomUUID();
    const input = { destinationAccount: "1000123456789", clearingValueETB: "100.00", referenceToken };
    const first = await executeNibLedgerClearing(input);
    const second = await executeNibLedgerClearing(input);
    assert.equal(second.nibReferenceId, first.nibReferenceId);
    assert.equal(second.idempotentReplay, true);
  });

  test("MOCK_LEDGER_FAIL_RATE=1 makes new clearings fail", async () => {
    const old = process.env.MOCK_LEDGER_FAIL_RATE;
    process.env.MOCK_LEDGER_FAIL_RATE = "1";
    try {
      const r = await executeNibLedgerClearing({
        destinationAccount: "1000123456789",
        clearingValueETB: "100.00",
        referenceToken: crypto.randomUUID(),
      });
      assert.equal(r.success, false);
    } finally {
      if (old === undefined) delete process.env.MOCK_LEDGER_FAIL_RATE;
      else process.env.MOCK_LEDGER_FAIL_RATE = old;
    }
  });

  test("rejects zero / missing amount and missing account", async () => {
    const id = crypto.randomUUID();
    assert.equal((await executeNibLedgerClearing({ destinationAccount: "1", clearingValueETB: "0", referenceToken: id })).success, false);
    assert.equal((await executeNibLedgerClearing({ clearingValueETB: "10", referenceToken: id })).success, false);
  });

  test("bank accounts are masked to the last 4 digits", () => {
    assert.equal(maskAccountNumber("1000123456789"), "****6789");
    assert.equal(maskAccountNumber(null), null);
  });
});

describe("lifecycle timeline", () => {
  const base = {
    status: "DELIVERED_PENDING_HANDSHAKE",
    createdAt: new Date("2026-10-14T09:00:00Z"),
    dispatchedAt: new Date("2026-10-14T10:00:00Z"),
    arrivedAt: new Date("2026-10-14T12:00:00Z"),
    waybillCode: "WB-20261014-8F3A21",
    otpExpiresAt: new Date("2026-10-14T12:10:00Z"),
    otpSecureHash: hashOtp("123456"),
  };

  test("matches the assignment example and marks expiry", () => {
    const t = buildTimeline(base, new Date("2026-10-14T12:05:00Z"));
    assert.deepEqual(t.map((e) => e.status), ["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE"]);
    assert.equal(t[1].waybillCode, "WB-20261014-8F3A21");
    assert.equal(t[2].otpExpired, false);
    assert.equal(buildTimeline(base, new Date("2026-10-14T12:11:00Z"))[2].otpExpired, true);
  });

  test("never contains the OTP hash", () => {
    assert.ok(!JSON.stringify(buildTimeline(base)).includes(base.otpSecureHash));
  });

  test("cancelled order shows reason and cancelledAt", () => {
    const t = buildTimeline({
      status: "CANCELLED",
      createdAt: base.createdAt,
      cancelledAt: new Date("2026-10-14T09:30:00Z"),
      updatedAt: new Date("2026-10-15T00:00:00Z"),
      cancelReason: "Changed requirement",
    });
    assert.deepEqual(t.at(-1), { status: "CANCELLED", at: new Date("2026-10-14T09:30:00Z"), reason: "Changed requirement" });
  });
});
