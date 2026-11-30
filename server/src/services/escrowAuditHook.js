// Audit events from Student 3's escrow engine, for Student 4's audit log.
//
// Student 4's branch has an AuditLog table and recordAuditLog(prisma, {...}).
// Student 3's schema does not have that table yet, so for now events are only logged.
//
// AFTER MERGING Student 4's branch, replace the body of recordEscrowAuditEvent with:
//   await recordAuditLog(prisma, { actorId, action, entityType, entityId, metadata });
// Nothing else in Student 3's code needs to change.

/**
 * @param {{ action: "ORDER_CANCELLED" | "DELIVERY_OTP_REISSUED",
 *           actorId: string|null, entityType: "ORDER", entityId: string, metadata?: object }} event
 */
export async function recordEscrowAuditEvent(event) {
  try {
    console.info(
      `[audit] ${event.action} ${event.entityType}=${event.entityId} actor=${event.actorId ?? "-"} ${JSON.stringify(event.metadata ?? {})}`
    );
  } catch {
    // Audit logging must never break or change the business result.
  }
}
