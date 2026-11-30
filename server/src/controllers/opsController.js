// Student 3 Week 5: cancellation, operator retry-clearing, reconciliation, EU reports.
import { AppError } from "../utils/errors.js";
import { cancelOrder, reissueDeliveryOtp } from "../services/orderWorkflowService.js";
import { runReconciliation } from "../services/reconciliationService.js";
import {
  getOrderStatusSummary,
  getRegionSummary,
  getSectorSummary,
  getWeeklyAllocationStream,
} from "../services/escrowReportingService.js";

// Wraps a handler so AppErrors become { success:false, message } with their status
function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof AppError) {
        return res.status(err.status).json({ success: false, message: err.message });
      }
      next(err);
    }
  };
}

// POST /api/orders/:id/cancel  { "reason": "..." }
export const cancelOrderHandler = handle(async (req, res) => {
  const data = await cancelOrder(req.params.id, req.user, req.body?.reason);
  res.json({ success: true, message: "Order cancelled. Voucher released and stock restored.", data });
});

// POST /api/ops/orders/:id/retry-clearing (operator)
export const retryClearingHandler = handle(async (req, res) => {
  const data = await reissueDeliveryOtp(req.params.id, req.user.id);
  res.json({
    success: true,
    message: "A new delivery OTP was sent to the beneficiary. Clearing will run when they confirm it.",
    data,
  });
});

// GET /api/ops/reconciliation (operator, EU officer)
export const reconciliationHandler = handle(async (req, res) => {
  res.json({ success: true, data: await runReconciliation() });
});

// GET /api/reports/* (operator, EU officer). Query: startDate, endDate (YYYY-MM-DD), excludeCancelled=true
export const weeklyAllocationStreamHandler = handle(async (req, res) => {
  res.json({ success: true, data: await getWeeklyAllocationStream(req.query) });
});
export const sectorSummaryHandler = handle(async (req, res) => {
  res.json({ success: true, data: await getSectorSummary(req.query) });
});
export const regionSummaryHandler = handle(async (req, res) => {
  res.json({ success: true, data: await getRegionSummary(req.query) });
});
export const orderStatusSummaryHandler = handle(async (req, res) => {
  res.json({ success: true, data: await getOrderStatusSummary(req.query) });
});
