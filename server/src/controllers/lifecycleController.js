import { prisma } from "../lib/prisma.js";
import { buildTimeline } from "../utils/lifecycle.js";

// GET /api/orders/:id/lifecycle
// Used by Student 1 (beneficiary), Student 2 (supplier) and Student 4 (operator) pages.
// Never returns the OTP or its hash.
export async function getOrderLifecycle(req, res, next) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        handshakes: {
          orderBy: { attemptedAt: "asc" },
          select: { id: true, success: true, message: true, attemptedAt: true },
        },
      },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const { role, startupProfile, supplierProfile } = req.user;
    if (role === "WOMEN_STARTUP_OWNER" && order.startupId !== startupProfile?.id) {
      return res.status(403).json({ success: false, message: "You do not have access to this order." });
    }
    if (role === "TIER1_SUPPLIER" && order.supplierId !== supplierProfile?.id) {
      return res.status(403).json({ success: false, message: "You do not have access to this order." });
    }

    res.json({
      success: true,
      data: {
        orderId: order.id,
        currentStatus: order.status,
        waybillCode: order.waybillCode,
        otpExpiresAt: order.otpExpiresAt,
        timeline: buildTimeline(order),
        // OTP confirmation attempts (DeliveryHandshake rows). Filled from Week 4 on.
        handshakeAttempts: order.handshakes,
      },
    });
  } catch (err) {
    next(err);
  }
}
