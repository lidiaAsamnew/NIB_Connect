import { Router } from "express";
import { authenticate, requireRole } from "../middleware/auth.js";
import { placeOrder, getOrderById } from "../controllers/orderController.js";
import { getOrderLifecycle } from "../controllers/lifecycleController.js";

const router = Router();

const ORDER_VIEWERS = ["WOMEN_STARTUP_OWNER", "TIER1_SUPPLIER", "NIB_SYSTEM_OPERATOR", "EU_COMPLIANCE_OFFICER"];

// Only startup owners can place orders
router.post("/", authenticate, requireRole("WOMEN_STARTUP_OWNER"), placeOrder);

// Order timeline
router.get("/:id/lifecycle", authenticate, requireRole(...ORDER_VIEWERS), getOrderLifecycle);

// One order: the owning startup, the order's supplier, operator, or EU officer
router.get("/:id", authenticate, requireRole(...ORDER_VIEWERS), getOrderById);

export default router;