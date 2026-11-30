import { prisma } from "../lib/prisma.js";
import { AppError } from "../utils/errors.js";
import { generateOtp, hashOtp } from "../utils/otp.js";
import { generateWaybillCode } from "../utils/waybill.js";
import { sendMockOtpSms } from "./otpDeliveryService.js";

// The only allowed moves for an order
export const allowedTransitions = {
  PLACED: ["DISPATCHED_IN_TRANSIT", "CANCELLED"],
  DISPATCHED_IN_TRANSIT: ["DELIVERED_PENDING_HANDSHAKE", "CANCELLED"],
  DELIVERED_PENDING_HANDSHAKE: ["VERIFIED_AND_CLEARED"],
  VERIFIED_AND_CLEARED: [],
  CANCELLED: [],
};

// Throws a clear error if the move is not allowed
export function assertValidTransition(currentStatus, nextStatus) {
  const allowed = allowedTransitions[currentStatus];
  if (!allowed) {
    throw new AppError(`Unknown order status: ${currentStatus}.`, 400);
  }
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      `Invalid status change: an order cannot move from ${currentStatus} to ${nextStatus}.`,
      409
    );
  }
}

// Never includes the OTP or its hash
function summarizeOrder(order) {
  return {
    id: order.id,
    status: order.status,
    startupId: order.startupId,
    supplierId: order.supplierId,
    waybillCode: order.waybillCode,
    dispatchedAt: order.dispatchedAt,
    arrivedAt: order.arrivedAt,
    otpExpiresAt: order.otpExpiresAt,
  };
}

function isDuplicateError(err) {
  return err?.code === "P2002" || /duplicate entry/i.test(err?.message || "");
}

// Loads the order and checks that it belongs to this supplier.
// `supplierId` may be EITHER the SupplierProfile id or the supplier's User id,
// so callers (e.g. Student 2's supplier controller) can pass whichever they have.
async function loadSupplierOrder(tx, orderId, supplierId) {
  if (!orderId || !supplierId) {
    throw new AppError("orderId and supplierId are required.", 400);
  }
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: {
      startup: { include: { user: true } },
      supplier: { select: { userId: true } },
    },
  });
  if (!order) throw new AppError("Order not found.", 404);
  if (order.supplierId !== supplierId && order.supplier.userId !== supplierId) {
    throw new AppError("This order does not belong to your supplier account.", 403);
  }
  return order;
}

/**
 * Supplier dispatches an order: PLACED -> DISPATCHED_IN_TRANSIT, with a unique waybill code.
 *
 * Usage from another module (Student 2):
 *   import { dispatchOrder } from "../services/orderWorkflowService.js";
 *   const order = await dispatchOrder(req.params.id, supplierProfileIdOrUserId);
 *
 * Throws AppError (err.status = 400/403/404/409) for business-rule failures.
 * Returns a safe summary (never the OTP or its hash).
 */
export async function dispatchOrder(orderId, supplierId) {
  // If two orders ever got the same waybill code, the database refuses it and we try a new one
  for (let attempt = 0; attempt < 5; attempt++) {
    const waybillCode = generateWaybillCode();
    try {
      return await prisma.$transaction(async (tx) => {
        const order = await loadSupplierOrder(tx, orderId, supplierId);

        if (order.status !== "PLACED") {
          throw new AppError("Only orders with status PLACED can be dispatched.", 409);
        }
        assertValidTransition(order.status, "DISPATCHED_IN_TRANSIT");

        // "where status = PLACED" stops two requests from dispatching the same order
        const updated = await tx.order.updateMany({
          where: { id: order.id, status: "PLACED" },
          data: {
            status: "DISPATCHED_IN_TRANSIT",
            waybillCode,
            dispatchedAt: new Date(),
          },
        });
        if (updated.count === 0) {
          throw new AppError("Order status changed. Please try again.", 409);
        }

        const fresh = await tx.order.findUnique({ where: { id: order.id } });
        return summarizeOrder(fresh);
      });
    } catch (err) {
      if (isDuplicateError(err)) continue;
      throw err;
    }
  }
  throw new AppError("Could not generate a unique waybill code. Please try again.", 500);
}

/**
 * Supplier marks an order arrived: DISPATCHED_IN_TRANSIT -> DELIVERED_PENDING_HANDSHAKE.
 * Generates a 6-digit OTP, stores ONLY its SHA-256 hash plus expiry
 * (OTP_EXPIRY_MINUTES, default 10), then sends the mock SMS to the beneficiary.
 * Same arguments, errors and return shape as dispatchOrder.
 */
export async function markOrderArrived(orderId, supplierId) {
  let otp; // the plain OTP only ever lives in this variable, never in the database

  const order = await prisma.$transaction(async (tx) => {
    const current = await loadSupplierOrder(tx, orderId, supplierId);

    if (current.status !== "DISPATCHED_IN_TRANSIT") {
      throw new AppError(
        "Only orders with status DISPATCHED_IN_TRANSIT can be marked as arrived.",
        409
      );
    }
    assertValidTransition(current.status, "DELIVERED_PENDING_HANDSHAKE");

    otp = generateOtp();
    const minutes = Number(process.env.OTP_EXPIRY_MINUTES) > 0 ? Number(process.env.OTP_EXPIRY_MINUTES) : 10;
    const now = new Date();
    const otpExpiresAt = new Date(now.getTime() + minutes * 60 * 1000);

    const updated = await tx.order.updateMany({
      where: { id: current.id, status: "DISPATCHED_IN_TRANSIT" },
      data: {
        status: "DELIVERED_PENDING_HANDSHAKE",
        otpSecureHash: hashOtp(otp),
        otpExpiresAt,
        arrivedAt: now,
      },
    });
    if (updated.count === 0) {
      throw new AppError("Order status changed. Please try again.", 409);
    }

    return { ...current, status: "DELIVERED_PENDING_HANDSHAKE", otpExpiresAt, arrivedAt: now };
  });

  // Only after the database change is saved do we "send" the SMS
  sendMockOtpSms({
    phoneNumber: order.startup.user.phoneNumber,
    otp,
    orderId: order.id,
  });

  return summarizeOrder(order);
}