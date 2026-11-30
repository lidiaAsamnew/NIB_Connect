// Builds the order timeline from the dates stored on the order.
// It never includes the OTP or its hash.
export function buildTimeline(order, now = new Date()) {
  const timeline = [{ status: "PLACED", at: order.createdAt }];

  if (order.dispatchedAt) {
    timeline.push({
      status: "DISPATCHED_IN_TRANSIT",
      at: order.dispatchedAt,
      waybillCode: order.waybillCode,
    });
  }
  if (order.arrivedAt) {
    timeline.push({
      status: "DELIVERED_PENDING_HANDSHAKE",
      at: order.arrivedAt,
      otpExpiresAt: order.otpExpiresAt,
      otpExpired: order.otpExpiresAt ? now > order.otpExpiresAt : null,
    });
  }
  if (order.clearedAt) {
    timeline.push({ status: "VERIFIED_AND_CLEARED", at: order.clearedAt });
  }
  if (order.status === "CANCELLED") {
    timeline.push({
      status: "CANCELLED",
      at: order.cancelledAt ?? order.updatedAt,
      reason: order.cancelReason ?? null,
    });
  }
  return timeline;
}