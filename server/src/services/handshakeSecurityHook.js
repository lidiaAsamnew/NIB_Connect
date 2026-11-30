// Security events from the delivery handshake, for Student 4's security module.
//
// Student 4's dashboard counts SecurityEvent rows with eventType
// "SUSPICIOUS_OTP_ATTEMPT" and "OTP_BRUTE_FORCE_SUSPECTED". Student 3's schema does
// not have the SecurityEvent table yet, so for now these are only logged.
//
// AFTER MERGING Student 4's branch, replace the body of reportHandshakeSecurityEvent with:
//   await recordSecurityEvent(prisma, { userId, orderId, ipAddress, eventType, message, metadata });
// Nothing else in Student 3's code needs to change.

/**
 * @param {{ eventType: "SUSPICIOUS_OTP_ATTEMPT" | "OTP_BRUTE_FORCE_SUSPECTED",
 *           orderId: string, userId?: string|null, ipAddress?: string|null,
 *           message: string, metadata?: object }} event
 */
export async function reportHandshakeSecurityEvent(event) {
  try {
    console.warn(
      `[security] ${event.eventType} order=${event.orderId} user=${event.userId ?? "-"} ip=${event.ipAddress ?? "-"}: ${event.message}`
    );
  } catch {
    // A failing security log must never break or change the handshake result.
  }
}
