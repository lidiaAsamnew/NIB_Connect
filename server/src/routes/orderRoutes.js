import { Router } from "express";
import { authenticate, requireRole } from "../middleware/auth.js";
import { placeOrder, getOrderById } from "../controllers/orderController.js";
import { getOrderLifecycle } from "../controllers/lifecycleController.js";
import { confirmDelivery, getClearingReceipt } from "../controllers/clearingController.js";
import { cancelOrderHandler } from "../controllers/opsController.js";

const router = Router();

const ORDER_VIEWERS = ["WOMEN_STARTUP_OWNER", "TIER1_SUPPLIER", "NIB_SYSTEM_OPERATOR", "EU_COMPLIANCE_OFFICER"];

// Only startup owners can place orders
router.post("/", authenticate, requireRole("WOMEN_STARTUP_OWNER"), placeOrder);

// Delivery handshake: the beneficiary submits the OTP. (Operator allowed outside production, for testing.)
router.post(
  "/:id/confirm-delivery",
  authenticate,
  requireRole("WOMEN_STARTUP_OWNER", "NIB_SYSTEM_OPERATOR"),
  confirmDelivery
);

// Cancel a PLACED order: owner startup, the order's supplier, or operator. Body { "reason": "..." }
router.post(
  "/:id/cancel",
  authenticate,
  requireRole("WOMEN_STARTUP_OWNER", "TIER1_SUPPLIER", "NIB_SYSTEM_OPERATOR"),
  cancelOrderHandler
);

// Receipt of a cleared order (bank account masked)
router.get("/:id/clearing-receipt", authenticate, requireRole(...ORDER_VIEWERS), getClearingReceipt);

// Order timeline
router.get("/:id/lifecycle", authenticate, requireRole(...ORDER_VIEWERS), getOrderLifecycle);

// One order: the owning startup, the order's supplier, operator, or EU officer
router.get("/:id", authenticate, requireRole(...ORDER_VIEWERS), getOrderById);

export default router;
