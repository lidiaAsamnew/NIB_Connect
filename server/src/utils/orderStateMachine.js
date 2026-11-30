// The order state machine (no database access, so it can be unit-tested on its own).
// Re-exported by services/orderWorkflowService.js, so existing imports keep working.
import { AppError } from "./errors.js";

// The only allowed moves for an order
export const allowedTransitions = {
  PLACED: ["DISPATCHED_IN_TRANSIT", "CANCELLED"],
  DISPATCHED_IN_TRANSIT: ["DELIVERED_PENDING_HANDSHAKE", "CANCELLED"],
  DELIVERED_PENDING_HANDSHAKE: ["VERIFIED_AND_CLEARED"],
  VERIFIED_AND_CLEARED: [],
  CANCELLED: [],
};

// Throws a clear error if the move is not allowed
export function assertValidTransition(currentStatus, nextStatus) {
  const allowed = allowedTransitions[currentStatus];
  if (!allowed) {
    throw new AppError(`Unknown order status: ${currentStatus}.`, 400);
  }
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      `Invalid status change: an order cannot move from ${currentStatus} to ${nextStatus}.`,
      409
    );
  }
}
