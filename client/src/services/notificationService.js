import api from "./api.js";

const DEMO_TYPES = ["ORDER_DISPATCHED", "ORDER_VERIFIED_AND_CLEARED", "VOUCHER_SETTLED", "SYSTEM_UPDATE"];
const demoKey = (ownerId) => `nib_notifications_demo_v1:${encodeURIComponent(ownerId)}`;

function readDemo(ownerId) {
  try {
    const stored = sessionStorage.getItem(demoKey(ownerId));
    if (stored) return JSON.parse(stored);
  } catch { /* Preview remains usable with an empty in-memory list. */ }
  return DEMO_TYPES.map((type, index) => ({ id: `DEMO-NOT-${index + 1}`, type, title: ["Order Dispatched", "Order Verified and Cleared", "Voucher Settled", "System Update"][index], message: ["Your order has been dispatched.", "Your order has been cleared.", "Your voucher has been settled.", "New features are available in NIB-Connect."][index], createdAt: new Date(Date.now() - index * 5 * 60000).toISOString(), read: index === 3 }));
}

function writeDemo(ownerId, notifications) {
  try { sessionStorage.setItem(demoKey(ownerId), JSON.stringify(notifications)); } catch { /* No notification data is sensitive; keep current UI state. */ }
}

export function createNotificationService(ownerId, { demo = false } = {}) {
  if (demo) return {
    getNotifications: async () => readDemo(ownerId),
    markRead: async (id) => { const next = readDemo(ownerId).map((item) => item.id === id ? { ...item, read: true } : item); writeDemo(ownerId, next); return next; },
    markAllRead: async () => { const next = readDemo(ownerId).map((item) => ({ ...item, read: true })); writeDemo(ownerId, next); return next; },
  };
  return {
    getNotifications: async ({ signal } = {}) => { const { data } = await api.get("/notifications", { signal }); return Array.isArray(data) ? data : data?.data; },
    markRead: async (id) => { await api.patch(`/notifications/${encodeURIComponent(id)}/read`); },
    markAllRead: async () => { await api.patch("/notifications/read-all"); },
  };
}

export function addDemoClearingNotifications(ownerId, orderId, voucherId) {
  const existing = readDemo(ownerId);
  const additions = [
    { id: `DEMO-CLEAR-${orderId}`, type: "ORDER_VERIFIED_AND_CLEARED", title: "Order Verified and Cleared", message: `Your order ${orderId} has been cleared.`, createdAt: new Date().toISOString(), read: false },
    { id: `DEMO-SETTLE-${voucherId}`, type: "VOUCHER_SETTLED", title: "Voucher Settled", message: `Voucher ${voucherId} has been settled.`, createdAt: new Date().toISOString(), read: false },
  ];
  writeDemo(ownerId, [...additions.filter((item) => !existing.some((entry) => entry.id === item.id)), ...existing]);
}
