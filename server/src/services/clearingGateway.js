// The Cryptographic Handshake Gateway (blueprint section 3), Student 3 Week 4.
//
// The supplier is paid ONLY when the beneficiary submits the correct, unexpired OTP
// for an order in DELIVERED_PENDING_HANDSHAKE. Everything that moves money happens in
// ONE Prisma transaction: if any step fails (wrong OTP, ledger failure, DB error)
// nothing is saved: the order stays DELIVERED_PENDING_HANDSHAKE, the voucher stays
// COMMITTED_TO_ORDER and no escrow rows exist.
//
// Every attempt is recorded in DeliveryHandshake. Successful attempts are written
// inside the transaction; failed ones AFTER the rollback (a row written inside a
// rolled-back transaction would disappear with it).
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../utils/errors.js";
import { hashOtp } from "../utils/otp.js";
import { executeNibLedgerClearing } from "./nibLedgerService.js";
import { forgetDevMockOtp } from "./otpDeliveryService.js";
import { reportHandshakeSecurityEvent } from "./handshakeSecurityHook.js";

export const HANDSHAKE_MESSAGES = {
  INVALID_OTP: "Invalid OTP. Please try again.",
  OTP_FORMAT: "OTP must be exactly 6 digits.",
  EXPIRED: "OTP expired.",
  ALREADY_CLEARED: "Order has already been verified and cleared.",
  NOT_READY: "Order is not ready for delivery handshake.",
  NO_OTP: "No OTP has been issued for this order.",
  LOCKED: "Too many failed OTP attempts. Contact NIB operations.",
  NOT_OWNER: "You can only confirm delivery of your own order.",
  DUPLICATE: "Duplicate settlement prevented.",
  NO_VOUCHER: "Order has no committed voucher. Settlement refused.",
  VOUCHER_STATE: "Voucher is not committed to this order. Settlement refused.",
  RACE: "Order is not in a valid state for clearing.",
  LEDGER_FAILED: "Ledger transfer failed. Please try again.",
  SUCCESS: "Delivery handshake verified and escrow cleared.",
};

function maxFailedAttempts() {
  const n = Number(process.env.OTP_MAX_FAILED_ATTEMPTS);
  return Number.isInteger(n) && n > 0 ? n : 5;
}

// A failed attempt that should be written to DeliveryHandshake after the rollback.
class HandshakeFailure extends AppError {
  constructor(message, status, { securityEvent = null } = {}) {
    super(message, status);
    this.securityEvent = securityEvent;
  }
}

// Constant-time comparison of two hex SHA-256 hashes
function hashesMatch(storedHex, submittedHex) {
  if (!storedHex || storedHex.length !== submittedHex.length) return false;
  return crypto.timingSafeEqual(Buffer.from(storedHex, "hex"), Buffer.from(submittedHex, "hex"));
}

function isUniqueViolation(err) {
  return err?.code === "P2002" || /duplicate entry/i.test(err?.message || "");
}

async function recordFailedAttempt({ orderId, userId, phoneNumber, ipAddress, otpHash, message }) {
  try {
    await prisma.deliveryHandshake.create({
      data: {
        orderId,
        submittedByUserId: userId || null,
        phoneNumber: phoneNumber || null,
        otpHash,
        ipAddress: ipAddress || null,
        success: false,
        message,
      },
    });
  } catch (err) {
    // Never hide the real handshake error because the audit write failed
    console.error("Could not record failed delivery handshake:", err.message);
  }
}

/**
 * Verifies the delivery OTP and settles escrow atomically.
 *
 * @param {string} orderId
 * @param {string} submittedOtp      6-digit code typed by the beneficiary
 * @param {string|null} operatorIp   request IP, for the audit record
 * @param {string|null} userId       User id of whoever submitted the OTP
 * @param {{ phoneNumber?: string, expectedStartupId?: string }} [options]
 *        expectedStartupId: if given, the order must belong to this StartupProfile (beneficiary check)
 * @returns {Promise<{ success: true, txnId: string, orderId: string, status: string, voucherId: string,
 *                     voucherStatus: string, clearingReference: string, settledAmount: string, clearedAt: Date }>}
 * @throws {AppError} with err.status 400/403/404/409/429/502 and a user-friendly message
 */
export async function processDeliveryHandshake(orderId, submittedOtp, operatorIp, userId, options = {}) {
  const { phoneNumber = null, expectedStartupId = null } = options;
  const otp = String(submittedOtp ?? "").trim();
  const otpHash = hashOtp(otp);
  const audit = { orderId, userId, phoneNumber, ipAddress: operatorIp, otpHash };

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { supplier: true },
        });
        if (!order) throw new AppError("Order not found.", 404); // nothing to attach an audit row to

        if (expectedStartupId && order.startupId !== expectedStartupId) {
          throw new HandshakeFailure(HANDSHAKE_MESSAGES.NOT_OWNER, 403, {
            securityEvent: "SUSPICIOUS_OTP_ATTEMPT",
          });
        }

        // Replay protection: a cleared order can never be cleared again
        if (order.status === "VERIFIED_AND_CLEARED") {
          throw new HandshakeFailure(HANDSHAKE_MESSAGES.ALREADY_CLEARED, 409, {
            securityEvent: "SUSPICIOUS_OTP_ATTEMPT",
          });
        }
        if (order.status !== "DELIVERED_PENDING_HANDSHAKE") {
          throw new HandshakeFailure(HANDSHAKE_MESSAGES.NOT_READY, 409);
        }
        if (!order.otpSecureHash) throw new HandshakeFailure(HANDSHAKE_MESSAGES.NO_OTP, 409);

        // Brute-force protection: limited wrong guesses per OTP
        const wrongGuesses = await tx.deliveryHandshake.count({
          where: {
            orderId,
            success: false,
            message: HANDSHAKE_MESSAGES.INVALID_OTP,
            // Only guesses against the CURRENT OTP count (an operator reissue resets the counter)
            ...((order.otpIssuedAt ?? order.arrivedAt)
              ? { attemptedAt: { gte: order.otpIssuedAt ?? order.arrivedAt } }
              : {}),
          },
        });
        if (wrongGuesses >= maxFailedAttempts()) {
          throw new HandshakeFailure(HANDSHAKE_MESSAGES.LOCKED, 429, {
            securityEvent: "OTP_BRUTE_FORCE_SUSPECTED",
          });
        }

        if (!/^\d{6}$/.test(otp)) throw new HandshakeFailure(HANDSHAKE_MESSAGES.OTP_FORMAT, 400);

        // Expiry is checked before the hash, so an expired OTP is never confirmed as "correct"
        if (order.otpExpiresAt && order.otpExpiresAt < new Date()) {
          throw new HandshakeFailure(HANDSHAKE_MESSAGES.EXPIRED, 400);
        }
        if (!hashesMatch(order.otpSecureHash, otpHash)) {
          const isLastAllowed = wrongGuesses + 1 >= maxFailedAttempts();
          throw new HandshakeFailure(HANDSHAKE_MESSAGES.INVALID_OTP, 400, {
            securityEvent: isLastAllowed ? "OTP_BRUTE_FORCE_SUSPECTED" : null,
          });
        }

        // Duplicate settlement guard (also enforced by the unique escrow reference)
        const existingCredit = await tx.escrowTransaction.findFirst({
          where: { orderId, direction: "CREDIT", status: "SUCCESS" },
        });
        if (existingCredit) throw new HandshakeFailure(HANDSHAKE_MESSAGES.DUPLICATE, 409);

        if (!order.voucherId) throw new HandshakeFailure(HANDSHAKE_MESSAGES.NO_VOUCHER, 409);

        // Conditional updates: if a parallel request already cleared it, count is 0
        const clearedAt = new Date();
        const updatedOrder = await tx.order.updateMany({
          where: { id: orderId, status: "DELIVERED_PENDING_HANDSHAKE" },
          data: { status: "VERIFIED_AND_CLEARED", clearedAt },
        });
        if (updatedOrder.count === 0) throw new HandshakeFailure(HANDSHAKE_MESSAGES.RACE, 409);

        const updatedVoucher = await tx.voucher.updateMany({
          where: { id: order.voucherId, status: "COMMITTED_TO_ORDER" },
          data: { status: "REDEEMED_AND_SETTLED" },
        });
        if (updatedVoucher.count === 0) throw new HandshakeFailure(HANDSHAKE_MESSAGES.VOUCHER_STATE, 409);

        // Mock NIB Bank clearing: money moves to the supplier only after all checks pass
        const clearing = await executeNibLedgerClearing({
          destinationAccount: order.supplier.bankAccountNumber,
          clearingValueETB: order.netAmountToPay,
          referenceToken: order.id,
        });
        if (!clearing.success) throw new HandshakeFailure(HANDSHAKE_MESSAGES.LEDGER_FAILED, 502);

        // Double-entry escrow record. Both references are unique, so a second settlement fails.
        await tx.escrowTransaction.createMany({
          data: [
            {
              orderId: order.id,
              voucherId: order.voucherId,
              direction: "DEBIT",
              amount: order.netAmountToPay,
              reference: `ESC-DBT-${order.id}`,
              description: "Escrow debit from beneficiary voucher commitment.",
              status: "SUCCESS",
            },
            {
              orderId: order.id,
              voucherId: order.voucherId,
              direction: "CREDIT",
              amount: order.netAmountToPay,
              reference: clearing.nibReferenceId,
              description: "Supplier settlement credit after delivery handshake.",
              status: "SUCCESS",
            },
          ],
        });

        await tx.deliveryHandshake.create({
          data: {
            orderId: order.id,
            submittedByUserId: userId || null,
            phoneNumber: phoneNumber || null,
            otpHash,
            ipAddress: operatorIp || null,
            success: true,
            message: HANDSHAKE_MESSAGES.SUCCESS,
          },
        });

        return {
          success: true,
          txnId: clearing.nibReferenceId,
          orderId: order.id,
          status: "VERIFIED_AND_CLEARED",
          voucherId: order.voucherId,
          voucherStatus: "REDEEMED_AND_SETTLED",
          clearingReference: clearing.nibReferenceId,
          settledAmount: order.netAmountToPay.toFixed(2),
          clearedAt,
        };
      },
      { timeout: 15000 }
    );

    forgetDevMockOtp(orderId); // a used OTP is never shown again
    return result;
  } catch (err) {
    let failure = err;
    if (isUniqueViolation(err)) failure = new HandshakeFailure(HANDSHAKE_MESSAGES.DUPLICATE, 409);

    if (failure instanceof HandshakeFailure) {
      await recordFailedAttempt({ ...audit, message: failure.message });
      if (failure.securityEvent) {
        await reportHandshakeSecurityEvent({
          eventType: failure.securityEvent,
          orderId,
          userId,
          ipAddress: operatorIp,
          message: failure.message,
        });
      }
      throw new AppError(failure.message, failure.status);
    }
    throw err;
  }
}
