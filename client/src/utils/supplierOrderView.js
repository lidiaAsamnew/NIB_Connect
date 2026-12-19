export const orderStatuses = [
  "PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE", "VERIFIED_AND_CLEARED",
];
export const statusLabels = {
  PLACED: "Placed", DISPATCHED_IN_TRANSIT: "In transit", DELIVERED_PENDING_HANDSHAKE: "Awaiting handshake", VERIFIED_AND_CLEARED: "Verified and cleared",
};
export function orderActions(status) {
  switch (status) {
    case "PLACED": return ["dispatch"];
    case "DISPATCHED_IN_TRANSIT": return ["arrive", "waybill"];
    case "DELIVERED_PENDING_HANDSHAKE": return ["waybill", "waiting"];
    case "VERIFIED_AND_CLEARED": return ["settlement", "waybill"];
    default: return [];
  }
}
export function formatEtb(value) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "—";
  return `${new Intl.NumberFormat("en-ET", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))} ETB`;
}
export function formatOrderDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
