import api from "./api.js";

const demoKey = (ownerId) => `nib_notifications_demo_v1:${encodeURIComponent(ownerId)}`;

function readDemo(ownerId) {
  try {
    const value = sessionStorage.getItem(demoKey(ownerId));
    if (value) return JSON.parse(value);
  } catch { /* Keep the demo notification view usable when tab storage is blocked. */ }
  return [
    { id: "DEMO-NOT-1", type: "ORDER_DISPATCHED", title: "Order Dispatched", message: "Your order ORD-DEMO-002 has been dispatched.", createdAt: new Date().toISOString(), read: false },
    { id: "DEMO-NOT-2", type: "ORDER_ARRIVED_PENDING_OTP", title: "Delivery Ready to Confirm", message: "Your order ORD-DEMO-003 is waiting for OTP confirmation.", createdAt: new Date(Date.now() - 5 * 60000).toISOString(), read: false },
  ];
}

function writeDemo(ownerId, notifications) {
  try { sessionStorage.setItem(demoKey(ownerId), JSON.stringify(notifications)); } catch { /* Session-only preview; it resets when the tab closes. */ }
}

function unwrap(body) {
  const notifications = Array.isArray(body) ? body : body?.success === true && Array.isArray(body.data) ? body.data : null;
  if (!notifications) throw new Error("The notification service returned an unexpected response.");
  return notifications;
}

export function createNotificationService(ownerId, { demo = false } = {}) {
  if (demo) return {
    getNotifications: async () => readDemo(ownerId),
    markRead: async (id) => { const next = readDemo(ownerId).map((item) => item.id === id ? { ...item, read: true } : item); writeDemo(ownerId, next); return next; },
    markAllRead: async () => { const next = readDemo(ownerId).map((item) => ({ ...item, read: true })); writeDemo(ownerId, next); return next; },
  };
  return {
    getNotifications: async ({ signal } = {}) => { const { data } = await api.get("/notifications", { signal }); return unwrap(data); },
    markRead: async (id) => { const { data } = await api.patch(`/notifications/${encodeURIComponent(id)}/read`); return Array.isArray(data?.data) ? data.data : null; },
    markAllRead: async () => { const { data } = await api.patch("/notifications/read-all"); return Array.isArray(data?.data) ? data.data : null; },
  };
}

export function addDemoClearingNotifications(ownerId, orderId, voucherId) {
  const existing = readDemo(ownerId);
  const now = new Date().toISOString();
  const additions = [
    { id: `DEMO-CLEAR-${orderId}`, type: "ORDER_VERIFIED_AND_CLEARED", title: "Order Verified and Cleared", message: `Your order ${orderId} has been cleared.`, createdAt: now, read: false },
    { id: `DEMO-SETTLE-${voucherId}`, type: "VOUCHER_SETTLED", title: "Voucher Settled", message: `Voucher ${voucherId} has been settled.`, createdAt: now, read: false },
  ];
  writeDemo(ownerId, [...additions.filter((item) => !existing.some((entry) => entry.id === item.id)), ...existing]);
}
