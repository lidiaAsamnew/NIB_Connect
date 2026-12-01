import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BadgeCheck, CheckCircle2, ClipboardList, Clock3, CreditCard, FileText, PackageCheck, ShoppingBag, ShoppingCart, Ticket, TrendingUp, UserRound, Zap } from "lucide-react";
import AccessRestricted from "../../components/AccessRestricted";
import StatusBadge from "../../components/StatusBadge";
import { ModuleError } from "../../components/beneficiary/ModuleState";
import { useAuth } from "../../context/AuthContext";
import useBeneficiaryResource from "../../hooks/useBeneficiaryResource";
import { createDashboardService } from "../../services/dashboardService.js";
import { formatMoney, formatOrderDate } from "../../utils/ordering.js";
import { formatVoucherAmount } from "../../utils/beneficiary.js";
import "../../styles/week5.css";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

function money(value, currency) { return formatVoucherAmount(value, currency); }

export default function Dashboard() {
  const { user } = useAuth();
  const demoKey = `nib_dashboard_preview_v1:${encodeURIComponent(user.id)}`;
  const [demo, setDemo] = useState(() => {
    if (!import.meta.env.DEV) return false;
    try { return sessionStorage.getItem(demoKey) === "demo"; } catch { return false; }
  });
  const service = useMemo(() => createDashboardService(user.id, { demo }), [user.id, demo]);
  const load = useCallback((options) => service.load(options), [service]);
  const resource = useBeneficiaryResource(load);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, []);
  const firstName = user?.fullName?.split(" ")[0] ?? "there";
  const data = resource.data;
  const chooseDemo = () => {
    try { sessionStorage.setItem(demoKey, demo ? "connected" : "demo"); } catch { /* The current view can still change in memory. */ }
    setDemo((current) => !current);
  };

  if (resource.status === "forbidden") return <AccessRestricted />;
  return <div className="w5-dashboard">
    <header className="w5-welcome"><div><h1>{greeting()}, {firstName}! <span aria-hidden="true">👋</span></h1><p>Here&rsquo;s what&rsquo;s happening with your NIB-Connect account today.</p></div>{import.meta.env.DEV && <button type="button" className="w5-preview-toggle" onClick={chooseDemo}>{demo ? "Use connected data" : "Preview sample dashboard"}</button>}</header>
    {demo && <p className="w5-demo-notice" role="note">Sample dashboard preview. Voucher and order metrics are demo data; no backend settlement is represented.</p>}
    {!online && <p className="w5-offline-notice" role="status">You appear to be offline. Please check your connection and retry.</p>}
    {resource.status === "loading" && <DashboardSkeleton />}
    {resource.status === "error" && <ModuleError title={online ? "Could not load your dashboard" : "You appear to be offline"} message={!online ? "You appear to be offline. Please check your connection and retry." : resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && data && <>
      {data.orders.latestOrder?.status === "VERIFIED_AND_CLEARED" && <section className="w6-completion" aria-label="Latest order completion"><div className="w6-completion-banner"><CheckCircle2 aria-hidden="true" /><div><h2>Congratulations, {user?.fullName?.split(" ")[0] ?? "there"}!</h2><p>Your order has been cleared successfully.</p></div></div><div className="w6-completion-summary"><section><h3><BadgeCheck aria-hidden="true" />Final Summary</h3><dl><div><dt>Order ID</dt><dd>{data.orders.latestOrder.id}</dd></div><div><dt>Status</dt><dd><StatusBadge status="VERIFIED_AND_CLEARED" /></dd></div><div><dt>Completed On</dt><dd>{formatOrderDate(data.orders.latestOrder.clearedAt ?? data.orders.latestOrder.createdAt)}</dd></div></dl></section><section><h3><Ticket aria-hidden="true" />Voucher Status</h3><div className="w6-settled-voucher"><CheckCircle2 aria-hidden="true" /><div><span>Status</span><strong><StatusBadge status={data.orders.latestOrder.voucherStatus ?? "REDEEMED_AND_SETTLED"} /></strong><p>Your voucher has been successfully used.</p></div></div></section></div></section>}
      <section className="w5-voucher-grid" aria-label="Voucher summary">
        {[
          ["Total Allocated", data.vouchers.allocated, Ticket, "green", "/vouchers"],
          ["Available Balance", data.vouchers.available, CreditCard, "green", "/vouchers"],
          ["Committed Value", data.vouchers.committed, FileText, "purple", "/vouchers"],
          ["Settled Value", data.vouchers.settled, CheckCircle2, "green", "/vouchers"],
        ].map(([label, value, Icon, tone, to]) => <Link key={label} className="w5-metric-card" to={to}><Icon aria-hidden="true" className={`w5-metric-icon tone-${tone}`} /><span className="w5-metric-label">{label}</span><strong>{money(value, data.vouchers.currency)}</strong><span className="w5-card-link">View details <ArrowRight aria-hidden="true" /></span></Link>)}
      </section>

      <div className="w5-summary-grid">
        <section className="w5-summary-card" aria-labelledby="order-summary-title"><h2 id="order-summary-title"><ShoppingCart aria-hidden="true" />Order Summary</h2><dl className="w5-order-counts">{[["Total Orders", data.orders.total, ClipboardList], ["Placed", data.orders.placed, Clock3], ["Dispatched", data.orders.dispatched, PackageCheck], ["Pending OTP", data.orders.pendingOtp, Clock3], ["Cleared", data.orders.cleared, BadgeCheck]].map(([label, value, Icon]) => <div key={label}><Icon aria-hidden="true" /><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
        <section className="w5-summary-card w5-financial-card" aria-labelledby="financial-impact-title"><h2 id="financial-impact-title"><TrendingUp aria-hidden="true" />Financial Impact</h2><dl><div><dt>Total Savings from Supplier Discounts</dt><dd>{formatMoney(data.savingsMinor, data.currency)}</dd></div><div><dt>Total Cleared Purchase Value</dt><dd>{formatMoney(data.clearedMinor, data.currency)}</dd></div></dl></section>
      </div>

      {data.orders.pendingOrder && <aside className="w5-pending-alert" role="status"><Clock3 aria-hidden="true" /><strong>You have a delivery waiting for OTP confirmation.</strong><Link to={`/orders/${encodeURIComponent(data.orders.pendingOrder.id)}`} className="w2-button">Confirm Now <ArrowRight aria-hidden="true" /></Link></aside>}

      <section className="w5-quick-actions" aria-labelledby="quick-actions-title"><h2 id="quick-actions-title"><Zap aria-hidden="true" />Quick Actions</h2><div>{[["Browse Products", "/products", ShoppingBag, "green"], ["Place New Order", "/orders/new", ShoppingCart, "green"], ["Confirm Delivery OTP", data.orders.pendingOrder ? `/orders/${encodeURIComponent(data.orders.pendingOrder.id)}` : "/orders", BadgeCheck, "green"], ["View My Orders", "/orders", ClipboardList, "purple"], ["Update Profile", "/startup/profile", UserRound, "green"]].map(([label, to, Icon, tone]) => <Link key={label} to={to} className={`w5-action-card tone-${tone}`}><Icon aria-hidden="true" /><span>{label}</span><ArrowRight aria-hidden="true" className="w5-action-arrow" /></Link>)}</div></section>

      <section className="w5-recent-orders" aria-labelledby="recent-orders-title"><header><h2 id="recent-orders-title"><ClipboardList aria-hidden="true" />Recent Orders</h2><Link to="/orders">View all <ArrowRight aria-hidden="true" /></Link></header>{data.recentOrders.length ? <div className="w5-recent-table-wrap"><table><thead><tr><th scope="col">Order ID</th><th scope="col">Supplier</th><th scope="col">Status</th><th scope="col">Date</th></tr></thead><tbody>{data.recentOrders.map((order) => <tr key={order.id}><td data-label="Order ID"><Link to={`/orders/${encodeURIComponent(order.id)}`}>{order.id}</Link></td><td data-label="Supplier">{order.supplierLabel}</td><td data-label="Status"><StatusBadge status={order.status} /></td><td data-label="Date">{formatOrderDate(order.createdAt)}</td></tr>)}</tbody></table></div> : <p className="w5-no-orders">No orders yet. <Link to="/products">Browse products</Link> to get started.</p>}</section>
    </>}
  </div>;
}

function DashboardSkeleton() {
  return <div className="w5-skeleton-dashboard" role="status" aria-label="Loading dashboard" aria-busy="true"><span className="sr-only">Loading your dashboard…</span>{Array.from({ length: 7 }, (_, index) => <div className="w5-skeleton-card" key={index} aria-hidden="true"><i /><i /><i /></div>)}</div>;
}
