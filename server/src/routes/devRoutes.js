import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { getDevMockOtp } from "../services/otpDeliveryService.js";

const router = Router();

// TEMPORARY dev helpers: never available in production
router.use((req, res, next) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(404).json({ success: false, message: "Not found." });
  }
  next();
});

// Gives the tester page the users and products it needs for its dropdowns
router.get("/tester-data", async (req, res, next) => {
  try {
    const [users, products, orders] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          fullName: true,
          role: true,
          startupProfile: { select: { id: true, businessName: true } },
          supplierProfile: { select: { id: true, companyName: true } },
        },
        orderBy: { fullName: "asc" },
      }),
      prisma.product.findMany({
        where: { isActive: true },
        select: { id: true, name: true, price: true, stockQuantity: true },
        orderBy: { name: "asc" },
      }),
      // Recent orders for the lifecycle test page (never includes OTP data)
      prisma.order.findMany({
        select: { id: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    res.json({
      success: true,
      data: {
        users,
        products: products.map((p) => ({ ...p, price: p.price.toFixed(2) })),
        orders,
      },
    });
  } catch (err) {
    next(err);
  }
});

// TEST-ONLY: the latest delivery OTP for an order (kept in server memory, never in MySQL).
// Operator only. Disabled when NODE_ENV=production (the guard at the top returns 404).
// Lost when the server restarts: mark the order arrived again on a fresh order to get a new one.
router.get(
  "/orders/:id/mock-otp",
  authenticate,
  requireRole("NIB_SYSTEM_OPERATOR"),
  (req, res) => {
    const entry = getDevMockOtp(req.params.id);
    if (!entry) {
      return res.status(404).json({
        success: false,
        message:
          "No mock OTP in memory for this order. OTPs are only kept until the server restarts.",
      });
    }
    res.json({
      success: true,
      message: "DEVELOPMENT ONLY. Never available in production.",
      data: { orderId: req.params.id, otp: entry.otp, sentTo: entry.phoneNumber, sentAt: entry.sentAt },
    });
  }
);

export default router;