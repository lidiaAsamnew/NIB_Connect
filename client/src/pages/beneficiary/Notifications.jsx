import { useCallback, useEffect, useState } from "react";
import { Bell, Check, Gift, Info, PackageCheck, Truck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { createNotificationService } from "../../services/notificationService.js";
import { formatOrderDate } from "../../utils/ordering.js";
import { CommerceFrame } from "../../components/beneficiary/OrderingUI";

const icons = { ORDER_DISPATCHED: Truck, ORDER_ARRIVED_PENDING_OTP: PackageCheck, ORDER_VERIFIED_AND_CLEARED: Check, VOUCHER_SETTLED: Gift };

export default function Notifications() {
  const { user } = useAuth();
  const demo = import.meta.env.DEV;
  const service = useCallback(() => createNotificationService(user.id, { demo }), [user.id, demo]);
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try {
      const result = await service().getNotifications();
      if (!Array.isArray(result)) throw new Error("The notification service returned an unexpected response.");
      setItems(result.map((item) => ({ ...item, read: item.read === true || item.isRead === true })));
    } catch { setError("Could not load notifications. Please try again."); }
  }, [service]);
  useEffect(() => {
    let active = true;
    service().getNotifications().then((result) => {
      if (!active) return;
      if (!Array.isArray(result)) throw new Error("Unexpected notification response");
      setItems(result.map((item) => ({ ...item, read: item.read === true || item.isRead === true })));
    }).catch(() => { if (active) setError("Could not load notifications. Please try again."); });
    return () => { active = false; };
  }, [service]);
  const markRead = async (item) => {
    if (item.read || busy) return;
    setBusy(true);
    try { const result = await service().markRead(item.id); if (Array.isArray(result)) setItems(result); else setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry)); }
    catch { setError("Could not update this notification. Please try again."); }
    finally { setBusy(false); }
  };
  const markAllRead = async () => {
    setBusy(true);
    try { const result = await service().markAllRead(); if (Array.isArray(result)) setItems(result); else setItems((current) => current.map((item) => ({ ...item, read: true }))); }
    catch { setError("Could not update notifications. Please try again."); }
    finally { setBusy(false); }
  };
  const unread = items.filter((item) => !item.read).length;
  return <CommerceFrame title="Notifications" description="Updates about your orders and vouchers" back={{ to: "/dashboard", label: "Back to Dashboard" }} action={unread > 0 && <button type="button" className="commerce-notification-mark-all" onClick={markAllRead} disabled={busy}>Mark all as read</button>}>
    {demo && <div className="commerce-demo-note" role="note"><Info aria-hidden="true" /><p><strong>Demo preview.</strong> Notifications are sample messages stored in this browser tab.</p></div>}
    {error && <p className="commerce-notification-error" role="alert">{error} <button type="button" onClick={load}>Try again</button></p>}
    {!error && items.length === 0 && <section className="w2-panel commerce-notifications-empty"><Bell aria-hidden="true" /><h2>You're all caught up</h2><p>New order and voucher updates will appear here.</p></section>}
    {items.length > 0 && <section className="w2-panel commerce-notifications" aria-label="Your notifications"><ul>{items.map((item) => { const Icon = icons[item.type] ?? Info; return <li key={item.id} className={item.read ? "is-read" : "is-unread"}><button type="button" onClick={() => markRead(item)} disabled={busy || item.read} aria-label={item.read ? `${item.title}, read` : `${item.title}, mark as read`}><span className="commerce-notification-icon"><Icon aria-hidden="true" /></span><span className="commerce-notification-copy"><strong>{item.title ?? item.type?.replaceAll("_", " ") ?? "Notification"}</strong><span>{item.message ?? "You have a new update."}</span></span><time dateTime={item.createdAt}>{formatOrderDate(item.createdAt, true)}</time>{!item.read && <span className="commerce-unread-dot" aria-label="Unread" />}</button></li>; })}</ul></section>}
  </CommerceFrame>;
}
