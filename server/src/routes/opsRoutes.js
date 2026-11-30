// /api/ops: NIB operations (Student 3). Student 4's /api/ops router uses different paths
// (/dashboard, /suppliers, /vouchers, GET /orders...), so both can be mounted together.
import { Router } from "express";
import { authenticate, requireRole } from "../middleware/auth.js";
import { reconciliationHandler, retryClearingHandler } from "../controllers/opsController.js";

const router = Router();

// Detects mismatches between vouchers, orders and escrow (read-only)
router.get(
  "/reconciliation",
  authenticate,
  requireRole("NIB_SYSTEM_OPERATOR", "EU_COMPLIANCE_OFFICER"),
  reconciliationHandler
);

// Recovery for an order stuck in DELIVERED_PENDING_HANDSHAKE: issues a new OTP (no payment happens here)
router.post(
  "/orders/:id/retry-clearing",
  authenticate,
  requireRole("NIB_SYSTEM_OPERATOR"),
  retryClearingHandler
);

export default router;
