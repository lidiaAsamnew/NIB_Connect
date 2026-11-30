import { Router } from "express";
import { authenticate, requireRole } from "../middleware/auth.js";
import { getMonitorSummary } from "../controllers/escrowMonitorController.js";
import {
  getClearingOverview,
  getOrderEscrowTransactions,
  listEscrowTransactions,
} from "../controllers/clearingController.js";

const router = Router();

const OVERSIGHT = ["NIB_SYSTEM_OPERATOR", "EU_COMPLIANCE_OFFICER"];
const ALL_ROLES = ["NIB_SYSTEM_OPERATOR", "EU_COMPLIANCE_OFFICER", "TIER1_SUPPLIER", "WOMEN_STARTUP_OWNER"];

// Counts per status + recent escrow transactions (operator / EU officer)
router.get("/monitor-summary", authenticate, requireRole(...OVERSIGHT), getMonitorSummary);

// Orders awaiting handshake + recently cleared, for the clearing monitor (operator / EU officer)
router.get("/clearing-overview", authenticate, requireRole(...OVERSIGHT), getClearingOverview);

// Escrow ledger rows. Operator/EU: all. Supplier: own CREDITs. Startup: own DEBITs.
router.get("/transactions", authenticate, requireRole(...ALL_ROLES), listEscrowTransactions);
router.get("/transactions/:orderId", authenticate, requireRole(...ALL_ROLES), getOrderEscrowTransactions);

export default router;
