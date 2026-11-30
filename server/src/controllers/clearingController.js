// Student 3 Week 4: delivery handshake, clearing receipt, escrow transaction APIs.
import { prisma } from "../lib/prisma.js";
import { AppError } from "../utils/errors.js";
import { processDeliveryHandshake } from "../services/clearingGateway.js";
import { maskAccountNumber } from "../services/nibLedgerService.js";

const isProduction = () => process.env.NODE_ENV === "production";

function sendAppError(err, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  return next(err);
}

// Throws 403 unless the logged-in user may see this order (owner startup, owner supplier, operator, EU)
function assertCanViewOrder(user, order) {
  if (user.role === "WOMEN_STARTUP_OWNER" && order.startupId !== user.startupProfile?.id) {
    throw new AppError("You do not have access to this order.", 403);
  }
  if (user.role === "TIER1_SUPPLIER" && order.supplierId !== user.supplierProfile?.id) {
    throw new AppError("You do not have access to this order.", 403);
  }
}

// ---------- POST /api/orders/:id/confirm-delivery ----------
// Beneficiary (owner of the order) submits { "otp": "123456" }.
// NIB operator may also confirm, but ONLY outside production (testing).
export async function confirmDelivery(req, res, next) {
  try {
    const { role, id: userId, phoneNumber, startupProfile } = req.user;

    if (role === "NIB_SYSTEM_OPERATOR" && isProduction()) {
      throw new AppError("Only the beneficiary can confirm delivery.", 403);
    }
    if (role === "WOMEN_STARTUP_OWNER" && !startupProfile) {
      throw new AppError("Startup profile not found.", 404);
    }

    const otp = req.body?.otp;
    if (otp === undefined || otp === null || String(otp).trim() === "") {
      throw new AppError("otp is required.", 400);
    }

    const receipt = await processDeliveryHandshake(req.params.id, String(otp), req.ip, userId, {
      phoneNumber,
      expectedStartupId: role === "WOMEN_STARTUP_OWNER" ? startupProfile.id : null,
    });

    res.json({
      success: true,
      message: "Delivery handshake verified. Escrow cleared.",
      data: {
        orderId: receipt.orderId,
        status: receipt.status,
        voucherStatus: receipt.voucherStatus,
        clearingReference: receipt.clearingReference,
        settledAmount: receipt.settledAmount,
        clearedAt: receipt.clearedAt,
      },
    });
  } catch (err) {
    sendAppError(err, res, next);
  }
}

// ---------- GET /api/orders/:id/clearing-receipt ----------
export async function getClearingReceipt(req, res, next) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        startup: { select: { businessName: true } },
        supplier: { select: { companyName: true, bankAccountNumber: true } },
        voucher: { select: { id: true, status: true } },
        escrowTransactions: { where: { direction: "CREDIT", status: "SUCCESS" }, take: 1 },
      },
    });
    if (!order) throw new AppError("Order not found.", 404);
    assertCanViewOrder(req.user, order);

    if (order.status !== "VERIFIED_AND_CLEARED") {
      throw new AppError(`Order has not been cleared yet (status: ${order.status}).`, 409);
    }

    const credit = order.escrowTransactions[0];
    res.json({
      success: true,
      data: {
        orderId: order.id,
        waybillCode: order.waybillCode,
        startupBusinessName: order.startup.businessName,
        supplierCompanyName: order.supplier.companyName,
        supplierAccountMasked: maskAccountNumber(order.supplier.bankAccountNumber),
        grossAmount: order.grossAmount.toFixed(2),
        discountApplied: order.discountApplied.toFixed(2),
        netAmountCleared: order.netAmountToPay.toFixed(2),
        voucherId: order.voucher?.id ?? order.voucherId,
        voucherStatus: order.voucher?.status ?? null,
        orderStatus: order.status,
        clearingReference: credit?.reference ?? null,
        clearedAt: order.clearedAt,
      },
    });
  } catch (err) {
    sendAppError(err, res, next);
  }
}

// ---------- escrow transaction visibility ----------
// Operator / EU officer: everything (read-only). Supplier: only CREDITs of own orders.
// Startup: only DEBITs of own orders.
function escrowScope(user) {
  switch (user.role) {
    case "NIB_SYSTEM_OPERATOR":
    case "EU_COMPLIANCE_OFFICER":
      return {};
    case "TIER1_SUPPLIER":
      if (!user.supplierProfile) throw new AppError("Supplier profile not found.", 404);
      return { direction: "CREDIT", order: { supplierId: user.supplierProfile.id } };
    case "WOMEN_STARTUP_OWNER":
      if (!user.startupProfile) throw new AppError("Startup profile not found.", 404);
      return { direction: "DEBIT", order: { startupId: user.startupProfile.id } };
    default:
      throw new AppError("You do not have permission to perform this action.", 403);
  }
}

function formatTransaction(t, user) {
  const row = {
    id: t.id,
    orderId: t.orderId,
    direction: t.direction,
    amount: t.amount.toFixed(2),
    reference: t.reference,
    description: t.description,
    status: t.status,
    createdAt: t.createdAt,
  };
  // Suppliers never see voucher ids (voucher details belong to the beneficiary)
  if (user.role !== "TIER1_SUPPLIER") row.voucherId = t.voucherId;
  return row;
}

// GET /api/escrow/transactions?direction=CREDIT&orderId=...&page=1&limit=20
export async function listEscrowTransactions(req, res, next) {
  try {
    const where = escrowScope(req.user);
    const { direction, orderId } = req.query;
    if (direction) {
      if (!["DEBIT", "CREDIT"].includes(direction)) {
        throw new AppError("direction must be DEBIT or CREDIT.", 400);
      }
      if (where.direction && where.direction !== direction) {
        return res.json({ success: true, data: [], pagination: { page: 1, limit: 0, total: 0 } });
      }
      where.direction = direction;
    }
    if (orderId) where.orderId = String(orderId);

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);

    const [rows, total] = await Promise.all([
      prisma.escrowTransaction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.escrowTransaction.count({ where }),
    ]);

    res.json({
      success: true,
      data: rows.map((t) => formatTransaction(t, req.user)),
      pagination: { page, limit, total },
    });
  } catch (err) {
    sendAppError(err, res, next);
  }
}

// GET /api/escrow/transactions/:orderId
export async function getOrderEscrowTransactions(req, res, next) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.orderId },
      select: { id: true, startupId: true, supplierId: true },
    });
    if (!order) throw new AppError("Order not found.", 404);
    assertCanViewOrder(req.user, order);

    const where = { ...escrowScope(req.user), orderId: order.id };
    delete where.order; // ownership already checked above
    const rows = await prisma.escrowTransaction.findMany({ where, orderBy: { createdAt: "asc" } });
    res.json({ success: true, data: rows.map((t) => formatTransaction(t, req.user)) });
  } catch (err) {
    sendAppError(err, res, next);
  }
}

// ---------- GET /api/escrow/clearing-overview (operator, EU officer) ----------
// For the internal clearing monitor: orders awaiting handshake + recently cleared.
export async function getClearingOverview(req, res, next) {
  try {
    const select = {
      id: true,
      status: true,
      waybillCode: true,
      netAmountToPay: true,
      arrivedAt: true,
      otpExpiresAt: true,
      clearedAt: true,
      startup: { select: { businessName: true } },
      supplier: { select: { companyName: true } },
      _count: { select: { handshakes: { where: { success: false } } } },
    };
    const [awaiting, cleared] = await Promise.all([
      prisma.order.findMany({
        where: { status: "DELIVERED_PENDING_HANDSHAKE" },
        orderBy: { arrivedAt: "desc" },
        take: 25,
        select,
      }),
      prisma.order.findMany({
        where: { status: "VERIFIED_AND_CLEARED" },
        orderBy: { clearedAt: "desc" },
        take: 25,
        select,
      }),
    ]);

    const now = new Date();
    const format = (o) => ({
      id: o.id,
      status: o.status,
      waybillCode: o.waybillCode,
      startupBusinessName: o.startup.businessName,
      supplierCompanyName: o.supplier.companyName,
      netAmountToPay: o.netAmountToPay.toFixed(2),
      arrivedAt: o.arrivedAt,
      otpExpiresAt: o.otpExpiresAt,
      otpExpired: o.status === "DELIVERED_PENDING_HANDSHAKE" && o.otpExpiresAt ? o.otpExpiresAt < now : null,
      failedAttempts: o._count.handshakes,
      clearedAt: o.clearedAt,
    });

    res.json({
      success: true,
      data: { awaitingHandshake: awaiting.map(format), recentlyCleared: cleared.map(format) },
    });
  } catch (err) {
    sendAppError(err, res, next);
  }
}
