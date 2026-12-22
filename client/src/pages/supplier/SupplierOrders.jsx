import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Building2, CalendarDays, Check, ClipboardList, Eye, FileText, Package, Printer, RefreshCw, Search, ShoppingCart, Truck } from "lucide-react";
import { SupplierHeading } from "../../components/supplier/SupplierUI";
import ProductArtwork from "../../components/supplier/ProductArtwork";
import useDebouncedValue from "../../hooks/useDebouncedValue";
import { dispatchSupplierOrder, getSupplierOrder, getSupplierWaybill, listSupplierOrders, markSupplierOrderArrived } from "../../services/supplierOrdersService";
import { formatEtb, formatOrderDate, orderActions, orderStatuses, statusLabels } from "../../utils/supplierOrderView";

const orderLink = id => `/supplier/orders/${encodeURIComponent(id)}`;
const waybillLink = id => `/supplier/waybills/${encodeURIComponent(id)}`;
const startupName = order => order.startup?.businessName || order.startupBusinessName || "—";
const supplierName = order => order.supplier?.companyName || order.supplierName || "—";
const displayId = order => order.orderId || order.id;
const resourceId = order => order.id || order.orderId;
function orderArtwork(order) {
  const name = (order.items?.[0]?.name || order.items?.[0]?.product?.name || "").toLowerCase();
  return [["cement", "cement"], ["steel", "steel"], ["paint", "paint"], ["pipe", "pipe"], ["roof", "roof"]].find(([word]) => name.includes(word))?.[1];
}

function useResource(key, fetcher) {
  const [result, setResult] = useState({ key: null });
  useEffect(() => {
    const controller = new AbortController();
    fetcher(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error.response?.data?.message || "Failed to load order information. Please try again." });
    });
    return () => controller.abort();
  }, [key, fetcher]);
  return result.key === key ? result : { loading: true };
}

function StatusBadge({ status }) {
  return <span className={`sp-order-status ${orderStatuses.includes(status) ? status.toLowerCase() : ""}`}>{statusLabels[status] || status || "Unknown"}</span>;
}

function OrderActions({ order, onAction, busy, details = false }) {
  const id = resourceId(order);
  const actions = orderActions(order.status);
  return <div className="sp-order-actions">
    {actions.includes("dispatch") && <button className="sp-primary" disabled={busy} onClick={() => onAction(id, "dispatch")}><Truck size={16} />Dispatch</button>}
    {actions.includes("arrive") && <button className="sp-primary" disabled={busy} onClick={() => onAction(id, "arrive")}><Check size={16} />Mark Arrived</button>}
    {!details && <Link className="sp-outline" to={orderLink(id)}><Eye size={16} />View Details</Link>}
    {actions.includes("waybill") && <Link className="sp-outline" to={waybillLink(id)}><FileText size={16} />View Waybill</Link>}
    {actions.includes("waiting") && <span className="sp-order-waiting">Waiting for beneficiary OTP</span>}
    {actions.includes("settlement") && <Link className="sp-outline" to={`/supplier/settlements/${encodeURIComponent(id)}`}><Check size={16} />View Settlement</Link>}
  </div>;
}

function useOrderActions() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [revision, setRevision] = useState(0);
  async function act(id, action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const response = await (action === "dispatch" ? dispatchSupplierOrder(id) : markSupplierOrderArrived(id));
      setMessage({ text: response.message || "Order updated successfully." });
      setRevision(n => n + 1);
    } catch (error) { setMessage({ text: error.response?.data?.message || "Unable to update this order. Please try again.", error: true }); }
    finally { pending.current = false; setBusy(false); }
  }
  return { act, busy, message, revision, refresh: () => setRevision(n => n + 1) };
}

function Notice({ message }) {
  return message && <div className={`sp-order-notice ${message.error ? "error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</div>;
}

function ResourceState({ resource, retry }) {
  if (resource.loading) return <div className="sp-panel sp-skeleton" role="status">Loading order information...</div>;
  if (resource.error) return <div className="sp-panel sp-empty" role="alert"><p>{resource.error}</p><button className="sp-outline" onClick={retry}><RefreshCw size={16} />Retry</button></div>;
  return null;
}

function Pages({ page, totalPages, change }) {
  if (totalPages <= 1) return null;
  return <nav className="sp-pagination sp-order-pages" aria-label="Order pages">
    <button disabled={page <= 1} onClick={() => change(page - 1)} aria-label="Previous page"><ArrowLeft size={16} /></button>
    {Array.from({ length: totalPages }, (_, i) => i + 1).map(n => <button key={n} aria-current={n === page ? "page" : undefined} onClick={() => change(n)}>{n}</button>)}
    <button disabled={page >= totalPages} onClick={() => change(page + 1)} aria-label="Next page"><ArrowRight size={16} /></button>
  </nav>;
}

export function SupplierOrders() {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") || "";
  const debounced = useDebouncedValue(search);
  const status = params.get("status") || "";
  const page = Math.max(1, Number.parseInt(params.get("page"), 10) || 1);
  const actions = useOrderActions();
  const fetcher = useCallback(signal => listSupplierOrders({ page, limit: 10, search: debounced, ...(status ? { status } : {}) }, signal), [page, debounced, status]);
  const resource = useResource(JSON.stringify([page, debounced, status, actions.revision]), fetcher);
  const orders = resource.data?.data || [];
  function update(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  }
  return <div className="sp-page">
    <SupplierHeading title="Supplier Orders" description="View and manage your supplier orders." icon={ShoppingCart} />
    <div className="sp-content sp-orders-content">
      <div className="sp-order-toolbar"><label className="sp-catalog-search"><Search size={19} /><input aria-label="Search orders" placeholder="Search orders..." value={search} onChange={e => update("search", e.target.value)} /></label>
        <select aria-label="Filter order status" value={status} onChange={e => update("status", e.target.value)}><option value="">All Status</option>{orderStatuses.map(s => <option key={s} value={s}>{statusLabels[s]}</option>)}</select>
        <button className="sp-primary" onClick={actions.refresh}><RefreshCw size={16} />Refresh</button>
      </div>
      <Notice message={actions.message} />
      <ResourceState resource={resource} retry={actions.refresh} />
      {!resource.loading && !resource.error && <>
        <div className="sp-order-stats">{[[ClipboardList, "Total Orders", resource.data?.meta?.total || 0, ""], [Package, "Placed on page", orders.filter(o => o.status === "PLACED").length, ""], [Truck, "In transit on page", orders.filter(o => o.status === "DISPATCHED_IN_TRANSIT").length, "transit"], [Check, "Cleared on page", orders.filter(o => o.status === "VERIFIED_AND_CLEARED").length, "cleared"]].map(([Icon, label, count, color]) => <div className={`sp-order-stat ${color}`} key={label}><Icon size={25} /><span>{label}<strong>{count}</strong></span></div>)}</div>
        {orders.length ? <div className="sp-order-list">{orders.map(order => <article className="sp-order-row" key={displayId(order)}>
          <div className="sp-order-identity"><span className="sp-order-icon">{orderArtwork(order) ? <ProductArtwork kind={orderArtwork(order)} /> : <ShoppingCart size={25} />}</span><div><Link to={orderLink(resourceId(order))}>Order #{displayId(order)}</Link><p><Building2 size={15} />{startupName(order)}</p><p><Package size={15} />{supplierName(order)}</p><p><CalendarDays size={15} />{formatOrderDate(order.createdAt)}</p></div></div>
          <div className="sp-order-amounts"><p>Gross Amount: {formatEtb(order.grossAmount)}</p><p>Discount: {formatEtb(order.discountApplied)}</p><strong>Net Amount: {formatEtb(order.netAmountToPay)}</strong></div>
          <StatusBadge status={order.status} /><OrderActions order={order} onAction={actions.act} busy={actions.busy} />
        </article>)}</div> : <div className="sp-panel sp-empty"><Package size={32} /><h2>No orders found</h2><p>Orders will appear here when they are available. Try changing your filters.</p></div>}
        <Pages page={page} totalPages={resource.data?.meta?.totalPages || 1} change={n => update("page", String(n))} />
      </>}
    </div>
  </div>;
}

function OrderItems({ items = [] }) {
  return <section className="sp-panel sp-order-section"><h2>Order Items</h2><div className="sp-table-wrap"><table><thead><tr><th>Product</th><th>Quantity</th><th>Unit Price</th><th>Line Total</th></tr></thead><tbody>{items.map((item, index) => <tr key={item.id || index}><td>{item.name || item.product?.name || "—"}</td><td>{item.quantity}</td><td>{formatEtb(item.unitPrice)}</td><td>{formatEtb(item.lineTotal ?? Number(item.unitPrice) * Number(item.quantity))}</td></tr>)}</tbody></table></div>{!items.length && <p>No order items available.</p>}</section>;
}

function OrderSummary({ order }) {
  return <section className="sp-panel sp-order-section"><h2>Order Summary</h2><dl className="sp-order-facts">
    <div><dt>Order ID</dt><dd>{displayId(order)}</dd></div><div><dt>Startup Business</dt><dd>{startupName(order)}</dd></div><div><dt>Supplier</dt><dd>{supplierName(order)}</dd></div>
    <div><dt>Created</dt><dd>{formatOrderDate(order.createdAt)}</dd></div><div><dt>Dispatched</dt><dd>{formatOrderDate(order.dispatchedAt)}</dd></div><div><dt>Arrived</dt><dd>{formatOrderDate(order.arrivedAt)}</dd></div>
    <div><dt>Waybill Code</dt><dd>{order.waybillCode || "—"}</dd></div><div><dt>Status</dt><dd><StatusBadge status={order.status} /></dd></div>
    <div><dt>Gross Amount</dt><dd>{formatEtb(order.grossAmount)}</dd></div><div><dt>Discount Applied</dt><dd>{formatEtb(order.discountApplied)}</dd></div><div><dt>Net Amount</dt><dd>{formatEtb(order.netAmountToPay)}</dd></div>
  </dl></section>;
}

export function SupplierOrderDetail() {
  const { id } = useParams();
  const actions = useOrderActions();
  const fetcher = useCallback(signal => getSupplierOrder(id, signal), [id]);
  const resource = useResource(JSON.stringify([id, actions.revision]), fetcher);
  const order = resource.data;
  const current = orderStatuses.indexOf(order?.status);
  return <div className="sp-page"><SupplierHeading title="Order Details" description="Review order information and progress." icon={ClipboardList} />
    <div className="sp-content sp-orders-content"><Link className="sp-back" to="/supplier/orders"><ArrowLeft size={16} />Back to orders</Link><Notice message={actions.message} /><ResourceState resource={resource} retry={actions.refresh} />
      {order && <><section className="sp-panel sp-order-section"><h2>Order #{displayId(order)}</h2><ol className="sp-timeline">{orderStatuses.map((s, i) => <li className={i <= current ? "complete" : ""} key={s}>{statusLabels[s]}</li>)}</ol><OrderActions order={order} onAction={actions.act} busy={actions.busy} details /></section>
        <OrderSummary order={order} /><OrderItems items={order.items} /></>}
    </div></div>;
}

export function SupplierWaybill() {
  const { orderId } = useParams();
  const [revision, setRevision] = useState(0);
  const fetcher = useCallback(signal => getSupplierWaybill(orderId, signal), [orderId]);
  const resource = useResource(JSON.stringify([orderId, revision]), fetcher);
  const order = resource.data;
  return <div className="sp-page"><SupplierHeading title="Digital Waybill" description="Review and print the shipment record." icon={FileText} />
    <div className="sp-content sp-orders-content sp-print-document"><div className="sp-print-controls"><Link className="sp-back" to={orderLink(orderId)}><ArrowLeft size={16} />Back to order</Link>{order && <button className="sp-primary" onClick={() => window.print()}><Printer size={16} />Print Waybill</button>}</div>
      <ResourceState resource={resource} retry={() => setRevision(n => n + 1)} />
      {order && <><section className="sp-panel sp-order-section"><h2>Waybill {order.waybillCode || "—"}</h2><dl className="sp-order-facts"><div><dt>Supplier TIN</dt><dd>{order.supplier?.tinNumber || "—"}</dd></div><div><dt>Startup Region</dt><dd>{order.startup?.region || "—"}</dd></div></dl></section><OrderSummary order={order} /><OrderItems items={order.items} /></>}
    </div></div>;
}
