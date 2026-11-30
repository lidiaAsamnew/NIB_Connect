// Shared order lifecycle constants and helpers (Student 3).

export const ORDER_STEPS = [
  { status: "PLACED", label: "Order placed" },
  { status: "DISPATCHED_IN_TRANSIT", label: "Dispatched / in transit" },
  { status: "DELIVERED_PENDING_HANDSHAKE", label: "Delivered, waiting for OTP confirmation" },
  { status: "VERIFIED_AND_CLEARED", label: "Verified and cleared" },
];

// "14 Oct 2026, 09:00"
export function formatDateTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
