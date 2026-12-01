const { recordAuditLog } = require("./auditService");
const { recordSecurityEvent } = require("./securityEventService");
const { hashOtp, hashesMatch } = require("../utils/otp");

const ORDER_ATTEMPT_LIMIT = 5;
const ORDER_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const USER_ATTEMPT_LIMIT = 20;
const USER_ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
const IP_ATTEMPT_LIMIT = 50;
const IP_ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
const LOCKOUT_MS = 10 * 60 * 1000;
const INVALID_OTP_MESSAGE = "Invalid OTP.";

class HandshakeFailure extends Error {
  constructor(message, status, eventType = null) {
    super(message);
    this.status = status;
    this.eventType = eventType;
  }
}

class DeliveryHandshakeError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function createAttempt(transaction, {
  orderId,
  userId,
  phoneNumber,
  ipAddress,
  otpHash,
  success,
  message,
  attemptedAt,
}) {
  return transaction.deliveryHandshake.create({
    data: {
      orderId,
      submittedByUserId: userId,
      phoneNumber,
      otpHash,
      ipAddress,
      success,
      message,
      attemptedAt,
    },
  });
}

async function recordSecurityEventOnce(prisma, {
  userId,
  orderId,
  ipAddress,
  eventType,
  message,
}) {
  const recent = await prisma.securityEvent.findFirst({
    where: {
      userId,
      orderId,
      ipAddress,
      eventType,
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (recent) return;

  await recordSecurityEvent(prisma, {
    userId,
    orderId,
    ipAddress,
    eventType,
    message,
    metadata: { reason: eventType },
  });
}

async function defaultClearOrder({ orderId, destinationAccount, amount, now }) {
  if (process.env.NODE_ENV === "production") {
    return { success: false, status: 503, message: "Production clearing is not configured." };
  }

  const numericAmount = Number(amount?.toString());
  if (!destinationAccount || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { success: false, status: 409, message: "Order is not ready for clearing." };
  }

  return {
    success: true,
    clearingReference: `NIB-DEMO-${orderId}`,
    settledAmount: numericAmount.toFixed(2),
    clearedAt: now,
  };
}

async function runSerializableTransaction(prisma, callback) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(callback, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error.code !== "P2034" || attempt >= 2) throw error;
    }
  }
}

function isUniqueViolation(error) {
  return error?.code === "P2002";
}

async function persistFailedAttempt(prisma, attempt) {
  await createAttempt(prisma, { ...attempt, success: false });
}

async function recordOtpAttemptFailure(prisma, userId, orderId, reason, statusCode) {
  await recordAuditLog(prisma, {
    actorId: userId,
    action: "OTP_ATTEMPT_FAILED",
    entityType: "ORDER",
    entityId: orderId,
    metadata: { reason, statusCode },
  });
}

async function processDeliveryHandshake(prisma, {
  orderId,
  userId,
  startupId,
  phoneNumber,
  ipAddress,
  otp,
  now = new Date(),
  clearOrder = defaultClearOrder,
}) {
  const attempt = {
    orderId,
    userId,
    phoneNumber,
    ipAddress,
    otpHash: hashOtp(otp),
    attemptedAt: now,
  };

  try {
    const result = await runSerializableTransaction(prisma, async (transaction) => {
      const recordFailedAudit = (reason, statusCode) =>
        recordOtpAttemptFailure(transaction, userId, orderId, reason, statusCode);
      const order = await transaction.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          startupId: true,
          status: true,
          voucherId: true,
          netAmountToPay: true,
          otpSecureHash: true,
          otpExpiresAt: true,
          otpLockedUntil: true,
          supplier: { select: { bankAccountNumber: true } },
        },
      });

      if (!order) {
        await recordFailedAudit("order_not_found", 404);
        return {
          failure: new HandshakeFailure(
            "Order not found.",
            404,
            "OTP_ORDER_NOT_FOUND",
          ),
        };
      }

      const orderWindowStart = new Date(now.getTime() - ORDER_ATTEMPT_WINDOW_MS);
      const userWindowStart = new Date(now.getTime() - USER_ATTEMPT_WINDOW_MS);
      const ipWindowStart = new Date(now.getTime() - IP_ATTEMPT_WINDOW_MS);
      const [orderAttempts, userAttempts, ipAttempts] = await Promise.all([
        transaction.deliveryHandshake.count({
          where: { orderId, attemptedAt: { gte: orderWindowStart } },
        }),
        transaction.deliveryHandshake.count({
          where: { submittedByUserId: userId, attemptedAt: { gte: userWindowStart } },
        }),
        transaction.deliveryHandshake.count({
          where: { ipAddress, attemptedAt: { gte: ipWindowStart } },
        }),
      ]);

      if (order.otpLockedUntil && order.otpLockedUntil > now) {
        await recordFailedAudit("order_locked", 429);
        return {
          failure: new HandshakeFailure(
            "Too many failed OTP attempts. Try again later.",
            429,
            "OTP_RATE_LIMITED",
          ),
        };
      }
      if (
        orderAttempts >= ORDER_ATTEMPT_LIMIT ||
        userAttempts >= USER_ATTEMPT_LIMIT ||
        ipAttempts >= IP_ATTEMPT_LIMIT
      ) {
        await recordFailedAudit("attempt_rate_limited", 429);
        return {
          failure: new HandshakeFailure(
            "Too many delivery confirmation attempts. Try again later.",
            429,
            "OTP_RATE_LIMITED",
          ),
        };
      }

      const failAndRecord = async (message, status, eventType = null) => {
        await createAttempt(transaction, {
          ...attempt,
          success: false,
          message,
        });
        await recordFailedAudit("confirmation_rejected", status);
        return { failure: new HandshakeFailure(message, status, eventType) };
      };

      if (order.startupId !== startupId) {
        return failAndRecord(
          "You can only confirm delivery for your own order.",
          403,
          "SUSPICIOUS_OTP_ATTEMPT",
        );
      }
      if (order.status === "VERIFIED_AND_CLEARED") {
        return failAndRecord(
          "Order has already been cleared.",
          409,
          "SUSPICIOUS_OTP_ATTEMPT",
        );
      }
      if (order.status !== "DELIVERED_PENDING_HANDSHAKE") {
        return failAndRecord("Order is not ready for delivery confirmation.", 409);
      }
      if (!order.otpSecureHash || !order.otpExpiresAt) {
        return failAndRecord("No active OTP has been issued for this order.", 409);
      }
      if (order.otpExpiresAt <= now) {
        return failAndRecord("OTP has expired.", 400);
      }
      if (!/^\d{6}$/.test(otp) || !hashesMatch(order.otpSecureHash, attempt.otpHash)) {
        const recentFailures = await transaction.deliveryHandshake.count({
          where: {
            orderId,
            success: false,
            message: INVALID_OTP_MESSAGE,
            attemptedAt: { gte: orderWindowStart },
          },
        });
        const lockoutStarted = recentFailures + 1 >= ORDER_ATTEMPT_LIMIT;
        await createAttempt(transaction, {
          ...attempt,
          success: false,
          message: INVALID_OTP_MESSAGE,
        });
        await recordFailedAudit("invalid_otp", lockoutStarted ? 429 : 400);
        if (lockoutStarted) {
          await transaction.order.update({
            where: { id: orderId },
            data: { otpLockedUntil: new Date(now.getTime() + LOCKOUT_MS) },
          });
        }
        return {
          failure: new HandshakeFailure(
            lockoutStarted
              ? "Too many failed OTP attempts. Try again later."
              : INVALID_OTP_MESSAGE,
            lockoutStarted ? 429 : 400,
            lockoutStarted ? "OTP_BRUTE_FORCE_SUSPECTED" : null,
          ),
        };
      }

      if (!order.voucherId) {
        return failAndRecord("Order has no committed voucher. Clearing was refused.", 409);
      }
      const voucher = await transaction.voucher.findUnique({
        where: { id: order.voucherId },
        select: { id: true, status: true },
      });
      if (!voucher || voucher.status !== "COMMITTED_TO_ORDER") {
        return failAndRecord("Voucher is not committed to this order.", 409);
      }
      const existingCredit = await transaction.escrowTransaction.findFirst({
        where: { orderId, direction: "CREDIT", status: "SUCCESS" },
        select: { id: true },
      });
      if (existingCredit) {
        return failAndRecord(
          "Duplicate settlement was prevented.",
          409,
          "SUSPICIOUS_OTP_ATTEMPT",
        );
      }

      const clearing = await clearOrder({
        orderId,
        destinationAccount: order.supplier.bankAccountNumber,
        amount: order.netAmountToPay,
        now,
      });
      if (!clearing.success) {
        return failAndRecord(
          "Clearing could not be completed.",
          [502, 503].includes(clearing.status) ? clearing.status : 502,
        );
      }
      const expectedAmount = Number(order.netAmountToPay?.toString());
      const settledAmount = Number(clearing.settledAmount?.toString());
      if (
        typeof clearing.clearingReference !== "string" ||
        clearing.clearingReference.trim().length === 0 ||
        clearing.clearingReference.length > 191 ||
        !Number.isFinite(expectedAmount) ||
        !Number.isFinite(settledAmount) ||
        settledAmount.toFixed(2) !== expectedAmount.toFixed(2) ||
        !(clearing.clearedAt instanceof Date) ||
        !Number.isFinite(clearing.clearedAt.getTime())
      ) {
        return failAndRecord("Clearing adapter returned an invalid result.", 502);
      }

      const updatedVoucher = await transaction.voucher.updateMany({
        where: { id: order.voucherId, status: "COMMITTED_TO_ORDER" },
        data: { status: "REDEEMED_AND_SETTLED" },
      });
      if (updatedVoucher.count !== 1) {
        throw new HandshakeFailure("Voucher state changed during clearing.", 409);
      }
      const updatedOrder = await transaction.order.updateMany({
        where: { id: orderId, status: "DELIVERED_PENDING_HANDSHAKE" },
        data: {
          status: "VERIFIED_AND_CLEARED",
          clearedAt: clearing.clearedAt,
          otpSecureHash: null,
          otpExpiresAt: null,
          otpLockedUntil: null,
        },
      });
      if (updatedOrder.count !== 1) {
        throw new HandshakeFailure(
          "Order is no longer available for clearing.",
          409,
          "SUSPICIOUS_OTP_ATTEMPT",
        );
      }

      await transaction.escrowTransaction.createMany({
        data: [
          {
            orderId,
            voucherId: order.voucherId,
            direction: "DEBIT",
            amount: expectedAmount.toFixed(2),
            reference: `ESC-DBT-${orderId}`,
            description: "Escrow debit after beneficiary delivery confirmation.",
            status: "SUCCESS",
          },
          {
            orderId,
            voucherId: order.voucherId,
            direction: "CREDIT",
            amount: expectedAmount.toFixed(2),
            reference: clearing.clearingReference,
            description: "Mock supplier settlement after delivery confirmation.",
            status: "SUCCESS",
          },
        ],
      });
      await createAttempt(transaction, {
        ...attempt,
        success: true,
        message: "Delivery confirmation verified.",
      });
      await recordAuditLog(transaction, {
        actorId: userId,
        action: "OTP_ATTEMPT_SUCCESS",
        entityType: "ORDER",
        entityId: orderId,
        metadata: { outcome: "verified" },
      });
      await recordAuditLog(transaction, {
        actorId: userId,
        action: "ORDER_CLEARED",
        entityType: "ORDER",
        entityId: orderId,
        metadata: {
          clearingReference: clearing.clearingReference,
          settledAmount: expectedAmount.toFixed(2),
        },
      });
      await recordAuditLog(transaction, {
        actorId: userId,
        action: "DELIVERY_HANDSHAKE_SUCCEEDED",
        entityType: "ORDER",
        entityId: orderId,
        metadata: { clearingReference: clearing.clearingReference },
      });

      return {
        data: {
          orderId,
          status: "VERIFIED_AND_CLEARED",
          voucherStatus: "REDEEMED_AND_SETTLED",
          clearingReference: clearing.clearingReference,
          settledAmount: expectedAmount.toFixed(2),
          clearedAt: clearing.clearedAt,
        },
      };
    });

    if (result.failure) {
      if (result.failure.eventType) {
        await recordSecurityEventOnce(prisma, {
          userId,
          orderId,
          ipAddress,
          eventType: result.failure.eventType,
          message: result.failure.message,
        });
      }
      throw new DeliveryHandshakeError(result.failure.message, result.failure.status);
    }
    return result.data;
  } catch (error) {
    if (error instanceof HandshakeFailure) {
      await persistFailedAttempt(prisma, {
        ...attempt,
        message: error.message,
      });
      await recordOtpAttemptFailure(prisma, userId, orderId, "clearing_transaction_failed", error.status);
      if (error.eventType) {
        await recordSecurityEventOnce(prisma, {
          userId,
          orderId,
          ipAddress,
          eventType: error.eventType,
          message: error.message,
        });
      }
      throw new DeliveryHandshakeError(error.message, error.status);
    }

    if (isUniqueViolation(error)) {
      await persistFailedAttempt(prisma, {
        ...attempt,
        message: "Duplicate settlement was prevented.",
      });
      await recordOtpAttemptFailure(prisma, userId, orderId, "duplicate_settlement", 409);
      await recordSecurityEventOnce(prisma, {
        userId,
        orderId,
        ipAddress,
        eventType: "SUSPICIOUS_OTP_ATTEMPT",
        message: "A duplicate delivery settlement was prevented.",
      });
      throw new DeliveryHandshakeError("Duplicate settlement was prevented.", 409);
    }

    throw error;
  }
}

module.exports = { DeliveryHandshakeError, processDeliveryHandshake };
