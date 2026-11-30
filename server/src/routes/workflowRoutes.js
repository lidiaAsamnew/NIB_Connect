
import { Router } from "express";
import { authenticate, requireRole } from "../middleware/auth.js";
import { dispatchOrderHandler, markArrivedHandler } from "../controllers/workflowController.js";

const router = Router();

// Student 2's supplier module can call these over HTTP, or call the service functions directly
router.post("/orders/:id/dispatch", authenticate, requireRole("TIER1_SUPPLIER"), dispatchOrderHandler);
router.post("/orders/:id/mark-arrived", authenticate, requireRole("TIER1_SUPPLIER"), markArrivedHandler);

export default router;