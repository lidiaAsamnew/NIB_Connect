const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { authenticate } = require("../middlewares/authMiddleware");
const { authorizePermission } = require("../middlewares/roleGuard");
const { validate } = require("../middlewares/validate");
const { recordSecurityEvent } = require("../services/securityEventService");
const {
  DeliveryHandshakeError,
  processDeliveryHandshake,
} = require("../services/deliveryHandshakeService");
const { idParamsSchema } = require("../validators/audit.validator");
const { confirmDeliverySchema } = require("../validators/order.validator");

function createOrderRouter({ prisma, jwtSecret, clearOrder }) {
  const router = express.Router();
  router.use(authenticate({ prisma, jwtSecret }));

  const createAttemptRateLimiter = ({ limit, keyGenerator }) => rateLimit({
    windowMs: 60 * 60 * 1000,
    limit,
    ...(keyGenerator ? { keyGenerator } : {}),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: async (req, res, next, options) => {
      try {
        if (req.rateLimit.used === options.limit + 1) {
          await recordSecurityEvent(prisma, {
            userId: req.user.id,
            ipAddress: req.ip,
            eventType: "OTP_RATE_LIMITED",
            message: "A delivery confirmation rate limit was exceeded.",
            metadata: { method: req.method, resource: req.path },
          });
        }
        return res.status(options.statusCode).json({
          success: false,
          message: "Too many delivery confirmation attempts. Please try again later.",
        });
      } catch (error) {
        return next(error);
      }
    },
  });
  const ipAttemptLimiter = createAttemptRateLimiter({ limit: 50 });
  const userAttemptLimiter = createAttemptRateLimiter({
    limit: 20,
    keyGenerator: (req) => req.user.id,
  });

  router.post(
    "/:id/confirm-delivery",
    ipAttemptLimiter,
    userAttemptLimiter,
    authorizePermission("orders", "readOwn"),
    validate(idParamsSchema, "params"),
    validate(confirmDeliverySchema),
    async (req, res, next) => {
      try {
        const startup = await prisma.startupProfile.findUnique({
          where: { userId: req.user.id },
          select: { id: true },
        });
        if (!startup) {
          return res.status(403).json({
            success: false,
            message: "An active startup profile is required to confirm delivery.",
          });
        }

        const data = await processDeliveryHandshake(prisma, {
          orderId: req.validatedParams.id,
          userId: req.user.id,
          startupId: startup.id,
          phoneNumber: req.user.phoneNumber,
          ipAddress: req.ip,
          otp: req.validatedBody.otp,
          clearOrder,
        });
        return res.json({
          success: true,
          message: "Delivery confirmation verified and clearing completed.",
          data,
        });
      } catch (error) {
        if (error instanceof DeliveryHandshakeError) {
          return res.status(error.status).json({ success: false, message: error.message });
        }
        return next(error);
      }
    },
  );

  return router;
}

module.exports = { createOrderRouter };
