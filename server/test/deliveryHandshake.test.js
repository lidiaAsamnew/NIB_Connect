const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { after, before, test } = require("node:test");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { hashOtp } = require("../src/utils/otp");

const jwtSecret = "delivery-handshake-test-secret-that-is-long-enough";

function matches(record, where = {}) {
  return Object.entries(where).every(([key, expected]) => {
    const actual = record[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if (expected.gte && actual < expected.gte) return false;
      if (expected.lte && actual > expected.lte) return false;
      return true;
    }
    return actual === expected;
  });
}

function project(record, select) {
  if (!record || !select) return record;
  return Object.fromEntries(Object.entries(select).flatMap(([key, selection]) => {
    if (selection === true) return [[key, record[key]]];
    if (selection && typeof selection === "object" && selection.select) {
      return [[key, project(record[key], selection.select)]];
    }
    return [];
  }));
}

function createModel(records) {
  return {
    async findMany({ where = {} } = {}) {
      return records.filter((record) => matches(record, where));
    },
    async findUnique({ where, select }) {
      const record = records.find((item) => matches(item, where));
      return project(record, select);
    },
    async findFirst({ where = {}, select }) {
      const record = records.find((item) => matches(item, where));
      return project(record, select);
    },
    async count({ where = {} } = {}) {
      return records.filter((record) => matches(record, where)).length;
    },
    async create({ data }) {
      const record = { id: randomUUID(), ...data, createdAt: new Date() };
      records.push(record);
      return record;
    },
    async update({ where, data }) {
      const record = records.find((item) => matches(item, where));
      if (!record) return null;
      Object.assign(record, data);
      return record;
    },
    async updateMany({ where, data }) {
      const matching = records.filter((record) => matches(record, where));
      matching.forEach((record) => Object.assign(record, data));
      return { count: matching.length };
    },
    async createMany({ data }) {
      records.push(...data.map((item) => ({ id: randomUUID(), ...item, createdAt: new Date() })));
      return { count: data.length };
    },
  };
}

function createFixture({ ownerCount = 2 } = {}) {
  const owners = Array.from({ length: ownerCount }, (_, index) => ({
    id: randomUUID(),
    fullName: `Startup Owner ${index + 1}`,
    email: `owner${index + 1}@example.test`,
    phoneNumber: `+2519110001${String(index + 1).padStart(2, "0")}`,
    role: "WOMEN_STARTUP_OWNER",
    isActive: true,
  }));
  const supplier = {
    bankAccountNumber: "123456789012",
  };
  const startupProfiles = owners.map((user) => ({ id: randomUUID(), userId: user.id }));
  const operator = {
    id: randomUUID(),
    fullName: "Operator",
    email: "operator@example.test",
    phoneNumber: "+251911000199",
    role: "NIB_SYSTEM_OPERATOR",
    isActive: true,
  };
  const supplierUser = {
    id: randomUUID(),
    fullName: "Supplier",
    email: "supplier@example.test",
    phoneNumber: "+251911000198",
    role: "TIER1_SUPPLIER",
    isActive: true,
  };
  const orderId = randomUUID();
  const voucherId = randomUUID();
  const orders = [{
    id: orderId,
    startupId: startupProfiles[0].id,
    status: "DELIVERED_PENDING_HANDSHAKE",
    voucherId,
    netAmountToPay: "87.50",
    otpSecureHash: hashOtp("482915"),
    otpExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    otpLockedUntil: null,
    supplier,
  }];
  const vouchers = [{ id: voucherId, status: "COMMITTED_TO_ORDER" }];
  const handshakes = [];
  const escrowTransactions = [];
  const securityEvents = [];
  const auditLogs = [];
  const notifications = [];
  const users = [...owners, operator, supplierUser];
  const prisma = {
    user: createModel(users),
    startupProfile: createModel(startupProfiles),
    order: createModel(orders),
    voucher: createModel(vouchers),
    deliveryHandshake: createModel(handshakes),
    escrowTransaction: createModel(escrowTransactions),
    securityEvent: createModel(securityEvents),
    auditLog: createModel(auditLogs),
    notification: createModel(notifications),
    async $transaction(callback) {
      return callback(prisma);
    },
  };
  return {
    auditLogs,
    escrowTransactions,
    handshakes,
    notifications,
    operator,
    orderId,
    orders,
    owners,
    prisma,
    securityEvents,
    startupProfiles,
    supplierUser,
    vouchers,
  };
}

function tokenFor(user) {
  return jwt.sign({ role: user.role, email: user.email }, jwtSecret, { subject: user.id });
}

async function withServer(fixture, callback, clearOrder) {
  const app = createApp({
    prisma: fixture.prisma,
    jwtSecret,
    ...(clearOrder ? { clearOrder } : {}),
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = async (orderId, user, otp = "482915") => {
    const response = await fetch(`${baseUrl}/api/orders/${orderId}/confirm-delivery`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenFor(user)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ otp }),
    });
    return { response, data: await response.json() };
  };
  try {
    await callback(request);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("only the order beneficiary can confirm delivery and settlement is atomic", async () => {
  const fixture = createFixture();
  await withServer(fixture, async (request) => {
    const otherOwner = await request(fixture.orderId, fixture.owners[1]);
    assert.equal(otherOwner.response.status, 403);
    assert.equal(fixture.handshakes.length, 1);
    assert.equal(fixture.handshakes[0].otpHash, hashOtp("482915"));
    assert.equal(fixture.securityEvents.some((event) =>
      event.eventType === "SUSPICIOUS_OTP_ATTEMPT"
    ), true);

    const deniedSupplier = await request(fixture.orderId, fixture.supplierUser);
    assert.equal(deniedSupplier.response.status, 403);
    const deniedOperator = await request(fixture.orderId, fixture.operator);
    assert.equal(deniedOperator.response.status, 403);
    assert.equal(fixture.securityEvents.some((event) =>
      event.eventType === "AUTHORIZATION_DENIED"
    ), true);

    const result = await request(fixture.orderId, fixture.owners[0]);
    assert.equal(result.response.status, 200);
    assert.equal(result.data.data.status, "VERIFIED_AND_CLEARED");
    assert.equal(result.data.data.voucherStatus, "REDEEMED_AND_SETTLED");
    assert.equal(fixture.orders[0].otpSecureHash, null);
    assert.equal(fixture.vouchers[0].status, "REDEEMED_AND_SETTLED");
    assert.equal(fixture.escrowTransactions.length, 2);
    assert.equal(fixture.handshakes.at(-1).success, true);
    assert.equal(fixture.handshakes.at(-1).otpHash, hashOtp("482915"));
    assert.equal(JSON.stringify(result.data).includes("482915"), false);
    assert.equal(JSON.stringify(result.data).includes("otpSecureHash"), false);
    assert.equal(fixture.auditLogs.some((log) => log.action === "OTP_ATTEMPT_SUCCESS"), true);
    assert.equal(fixture.auditLogs.some((log) => log.action === "ORDER_CLEARED"), true);
    assert.equal(fixture.auditLogs.some((log) =>
      log.action === "DELIVERY_HANDSHAKE_SUCCEEDED"
    ), true);
    assert.equal(JSON.stringify(fixture.auditLogs).includes("482915"), false);
    assert.equal(JSON.stringify(fixture.auditLogs).includes("otpHash"), false);

    const replay = await request(fixture.orderId, fixture.owners[0]);
    assert.equal(replay.response.status, 409);
    assert.equal(fixture.escrowTransactions.length, 2);
    assert.equal(fixture.securityEvents.some((event) =>
      event.eventType === "SUSPICIOUS_OTP_ATTEMPT"
    ), true);
  });
});

test("five invalid OTPs trigger a ten-minute lockout and security event", async () => {
  const fixture = createFixture();
  await withServer(fixture, async (request) => {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const result = await request(fixture.orderId, fixture.owners[0], "000000");
      assert.equal(result.response.status, attempt === 5 ? 429 : 400);
    }

    assert.equal(fixture.handshakes.length, 5);
    assert.equal(fixture.handshakes.every((item) =>
      item.otpHash === hashOtp("000000")
    ), true);
    assert.equal(fixture.auditLogs.filter((log) => log.action === "OTP_ATTEMPT_FAILED").length, 5);
    assert.equal(JSON.stringify(fixture.auditLogs).includes("000000"), false);
    assert.equal(fixture.orders[0].otpLockedUntil.getTime() > Date.now(), true);
    assert.equal(fixture.securityEvents.some((event) =>
      event.eventType === "OTP_BRUTE_FORCE_SUSPECTED"
    ), true);

    const lockedAttempt = await request(fixture.orderId, fixture.owners[0]);
    assert.equal(lockedAttempt.response.status, 429);
    assert.equal(fixture.orders[0].status, "DELIVERED_PENDING_HANDSHAKE");
    assert.equal(fixture.escrowTransactions.length, 0);
  });
});

test("expired OTPs and missing or malformed order identifiers are rejected", async () => {
  const fixture = createFixture();
  fixture.orders[0].otpExpiresAt = new Date(Date.now() - 1000);
  await withServer(fixture, async (request) => {
    const expired = await request(fixture.orderId, fixture.owners[0]);
    assert.equal(expired.response.status, 400);
    assert.equal(fixture.handshakes[0].success, false);

    const malformed = await request("not-an-order-id", fixture.owners[0]);
    assert.equal(malformed.response.status, 400);
  });
});

test("per-user confirmation limit is enforced for unknown order IDs too", async () => {
  const fixture = createFixture();
  const missingOrderId = randomUUID();
  await withServer(fixture, async (request) => {
    for (let attempt = 1; attempt <= 21; attempt += 1) {
      const result = await request(missingOrderId, fixture.owners[0]);
      assert.equal(result.response.status, attempt === 21 ? 429 : 404);
    }
    assert.equal(fixture.securityEvents.some((event) =>
      event.eventType === "OTP_RATE_LIMITED"
    ), true);
  });
});

test("per-IP confirmation limit is enforced across different users", async () => {
  const fixture = createFixture({ ownerCount: 51 });
  const missingOrderId = randomUUID();
  await withServer(fixture, async (request) => {
    for (let attempt = 1; attempt <= 51; attempt += 1) {
      const result = await request(missingOrderId, fixture.owners[attempt - 1]);
      assert.equal(result.response.status, attempt === 51 ? 429 : 404);
    }
    assert.equal(fixture.securityEvents.some((event) =>
      event.eventType === "OTP_RATE_LIMITED"
    ), true);
  });
});

test("the built-in mock clearing adapter fails closed in production", async () => {
  const fixture = createFixture();
  const previousNodeEnv = process.env.NODE_ENV;
  const previousClientOrigin = process.env.CLIENT_ORIGIN;
  process.env.NODE_ENV = "production";
  process.env.CLIENT_ORIGIN = "https://frontend.example.test";
  try {
    await withServer(fixture, async (request) => {
      const result = await request(fixture.orderId, fixture.owners[0]);
      assert.equal(result.response.status, 503);
      assert.equal(fixture.orders[0].status, "DELIVERED_PENDING_HANDSHAKE");
      assert.equal(fixture.vouchers[0].status, "COMMITTED_TO_ORDER");
      assert.equal(fixture.escrowTransactions.length, 0);
      assert.equal(fixture.handshakes[0].success, false);
    });
  } finally {
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }
    if (previousClientOrigin === undefined) {
      delete process.env.CLIENT_ORIGIN;
    } else {
      process.env.CLIENT_ORIGIN = previousClientOrigin;
    }
  }
});

test("invalid clearing results cannot settle an order or voucher", async () => {
  const fixture = createFixture();
  await withServer(fixture, async (request) => {
    const result = await request(fixture.orderId, fixture.owners[0]);
    assert.equal(result.response.status, 502);
    assert.equal(fixture.orders[0].status, "DELIVERED_PENDING_HANDSHAKE");
    assert.equal(fixture.vouchers[0].status, "COMMITTED_TO_ORDER");
    assert.equal(fixture.escrowTransactions.length, 0);
    assert.equal(fixture.handshakes[0].success, false);
  }, async () => ({
    success: true,
    clearingReference: "",
    settledAmount: "1.00",
    clearedAt: new Date(),
  }));
});

test("clearing provider errors are not returned to the beneficiary", async () => {
  const fixture = createFixture();
  await withServer(fixture, async (request) => {
    const result = await request(fixture.orderId, fixture.owners[0]);
    assert.equal(result.response.status, 502);
    assert.equal(JSON.stringify(result.data).includes("private bank detail"), false);
    assert.equal(fixture.orders[0].status, "DELIVERED_PENDING_HANDSHAKE");
    assert.equal(fixture.handshakes[0].success, false);
  }, async () => ({
    success: false,
    status: 502,
    message: "private bank detail",
  }));
});

test("production API errors do not expose internal clearing details", async () => {
  const fixture = createFixture();
  const previousNodeEnv = process.env.NODE_ENV;
  const previousClientOrigin = process.env.CLIENT_ORIGIN;
  const originalConsoleError = console.error;
  const logs = [];
  process.env.NODE_ENV = "production";
  process.env.CLIENT_ORIGIN = "https://frontend.example.test";
  console.error = (...args) => logs.push(args);
  try {
    await withServer(fixture, async (request) => {
      const result = await request(fixture.orderId, fixture.owners[0]);
      assert.equal(result.response.status, 500);
      assert.equal(JSON.stringify(result.data).includes("private clearing detail"), false);
    }, async () => {
      throw new Error("private clearing detail");
    });
  } finally {
    console.error = originalConsoleError;
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }
    if (previousClientOrigin === undefined) {
      delete process.env.CLIENT_ORIGIN;
    } else {
      process.env.CLIENT_ORIGIN = previousClientOrigin;
    }
  }
  assert.deepEqual(logs, [["Unhandled API error."]]);
});
