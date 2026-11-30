// /api/reports: EU MEAL reporting data for Student 5's compliance dashboard (read-only).
import { Router } from "express";
import { authenticate, requireRole } from "../middleware/auth.js";
import {
  orderStatusSummaryHandler,
  regionSummaryHandler,
  sectorSummaryHandler,
  weeklyAllocationStreamHandler,
} from "../controllers/opsController.js";

const router = Router();
const READERS = ["EU_COMPLIANCE_OFFICER", "NIB_SYSTEM_OPERATOR"];

router.get("/weekly-allocation-stream", authenticate, requireRole(...READERS), weeklyAllocationStreamHandler);
router.get("/sector-summary", authenticate, requireRole(...READERS), sectorSummaryHandler);
router.get("/region-summary", authenticate, requireRole(...READERS), regionSummaryHandler);
router.get("/order-status-summary", authenticate, requireRole(...READERS), orderStatusSummaryHandler);

export default router;
