import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, BarChart3, Box, CalendarDays, Check, Clock, ClipboardList, RefreshCw, Search, Truck, TrendingUp, Wallet } from "lucide-react";
import { SupplierHeading } from "../../components/supplier/SupplierUI";
import { OrderStatusChart, SettlementTrendChart } from "../../components/supplier/DashboardCharts";
import { useSupplierWorkspace } from "../../context/useSupplierWorkspace";
import useDebouncedValue from "../../hooks/useDebouncedValue";
import { getSupplierDashboard } from "../../services/supplierDashboardService";
import { dispatchSupplierOrder, markSupplierOrderArrived } from "../../services/supplierOrdersService";
import { formatEtb, formatOrderDate, orderStatuses, statusLabels } from "../../utils/supplierOrderView";
import { ProductEditor } from "./ProductCatalog";

function DashboardSkeleton() {
  return <div className="sd-skeleton" role="status" aria-label="Loading dashboard"><span className="sr-only">Loading dashboard...</span>
    <div className="sd-metrics">{Array.from({ length: 7 }, (_, i) => <i key={i} />)}</div>
    <div className="sd-grid"><i /><i /><i /><i /></div>
  </div>;
}

function DateFilter({ params, update }) {
  const [custom, setCustom] = useState(false);
  const [from, setFrom] = useState(params.get("from") || "");
  const [to, setTo] = useState(params.get("to") || "");
  const [error, setError] = useState("");
  function choose(value) {
    if (value === "custom") { setFrom(params.get("from") || ""); setTo(params.get("to") || ""); setCustom(true); return; }
    setCustom(false); setError(""); update({ days: value, from: "", to: "" });
  }
  function apply(event) {
    event.preventDefault();
    if (!from || !to || from > to || (new Date(to) - new Date(from)) / 86400000 > 365) {
      setError("Choose a valid range of up to 366 days."); return;
    }
    setError(""); update({ from, to, days: "" }); setCustom(false);
  }
  return <div className="sd-date-filter">
    <label><CalendarDays size={17} /><select aria-label="Dashboard date range" value={custom || params.get("from") ? "custom" : params.get("days") || "30"} onChange={e => choose(e.target.value)}>
      <option value="7">Last 7 Days</option><option value="30">Last 30 Days</option><option value="90">Last 90 Days</option><option value="custom">Custom Range</option>
    </select></label>
    {!custom && params.get("from") && <button type="button" className="sp-outline" onClick={() => { setFrom(params.get("from") || ""); setTo(params.get("to") || ""); setCustom(true); }}>Edit range</button>}
    {custom && <form onSubmit={apply}><label>From <input type="date" required value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label>To <input type="date" required value={to} onChange={e => setTo(e.target.value)} /></label>
      <button className="sp-primary">Apply</button><button type="button" className="sp-outline" onClick={() => setCustom(false)}>Cancel</button>
      {error && <span role="alert">{error}</span>}</form>}
  </div>;
}

function Metrics({ inventory, operations }) {
  const cards = [
    [Box, "Active Products", inventory.activeProducts, "of " + inventory.totalProducts + " total", "blue", "/supplier/products?status=active"],
    [AlertTriangle, "Low Stock", inventory.lowStockProducts, "1–10 units", "orange", "#inventory-alerts"],
    [ClipboardList, "Pending Dispatch", operations?.ordersByStatus.PLACED, "orders", "blue", "/supplier/orders?status=PLACED"],
    [Truck, "In Transit", operations?.ordersByStatus.DISPATCHED_IN_TRANSIT, "orders", "orange", "/supplier/orders?status=DISPATCHED_IN_TRANSIT"],
    [Clock, "Pending Handshake", operations?.ordersByStatus.DELIVERED_PENDING_HANDSHAKE, "orders", "orange", "/supplier/orders?status=DELIVERED_PENDING_HANDSHAKE"],
    [Check, "Cleared Settlements", operations?.ordersByStatus.VERIFIED_AND_CLEARED, "orders", "green", "/supplier/settlements"],
    [Wallet, "Total Settled Amount", operations ? formatEtb(operations.totalSettledValue) : null, "in selected period", "green", "/supplier/settlements"],
  ];
  return <div className="sd-metrics">{cards.map(([Icon, label, value, note, color, path]) => {
    const content = <><span className="sd-metric-icon"><Icon size={22} /></span><div><span>{label}</span><strong>{value ?? "—"}</strong><small>{value == null ? "Workflow unavailable" : note}</small></div></>;
    if (path?.startsWith("#")) return <a className={"sd-metric " + color} key={label} href={path}>{content}</a>;
    return path ? <Link className={"sd-metric " + color} key={label} to={path}>{content}</Link> : <article className={"sd-metric " + color} key={label}>{content}</article>;
  })}</div>;
}

function InventoryAlerts({ products, params, update, onEdit }) {
  return <section id="inventory-alerts" className="sd-panel sd-inventory"><div className="sd-panel-heading"><h2><AlertTriangle size={20} />Inventory Alerts</h2>
    <Link to="/supplier/products">View All Products</Link></div>
    <div className="sd-inventory-filters"><label>Product status <select value={params.get("productStatus") || "all"} onChange={e => update({ productStatus: e.target.value })}>
      <option value="all">Stock alerts</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="active">Active</option><option value="inactive">Inactive</option>
    </select></label><label><Search size={16} /><input aria-label="Search inventory" placeholder="Search products..." value={params.get("productSearch") || ""} onChange={e => update({ productSearch: e.target.value })} /></label></div>
    {products.length ? <ul>{products.map(product => <li key={product.id}><div><strong>{product.name}</strong><small>Stock: {product.stockQuantity}</small></div>
      <span className={"sd-stock-badge " + (product.stockQuantity === 0 ? "out" : product.stockQuantity <= 10 ? "low" : "")}>{!product.isActive ? "Inactive" : product.stockQuantity === 0 ? "Out of Stock" : product.stockQuantity <= 10 ? "Low Stock" : "In Stock"}</span>
      <button className="sp-outline" onClick={() => onEdit(product)}>{product.stockQuantity <= 10 ? "Restock / Edit" : "Edit Product"}</button>
      <Link className="sp-outline" to={`/supplier/products?search=${encodeURIComponent(product.name)}`}>View Product</Link>
    </li>)}</ul> : <p className="sd-muted">No products match these inventory filters.</p>}
  </section>;
}

function OperationalOrders({ orders, params, update, onAction, busy }) {
  return <section className="sd-panel sd-orders"><div className="sd-panel-heading"><h2><ClipboardList size={20} />Operational Orders</h2>
    <Link to="/supplier/orders">View All Orders</Link></div>
    <div className="sd-order-filters"><label>Order status <select value={params.get("status") || ""} onChange={e => update({ status: e.target.value })}>
      <option value="">All Statuses</option>{orderStatuses.map(s => <option key={s} value={s}>{statusLabels[s]}</option>)}
    </select></label><label><Search size={16} /><input aria-label="Search operational orders" placeholder="Search orders..." value={params.get("search") || ""} onChange={e => update({ search: e.target.value })} /></label></div>
    {orders.length ? <div className="sp-table-wrap"><table><thead><tr>{["Order ID", "Startup", "Waybill Code", "Status", "Net Amount", "Date", "Action"].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
      <tbody>{orders.map(order => <tr key={order.id}><td><Link to={`/supplier/orders/${encodeURIComponent(order.id)}`}>{order.id}</Link></td><td>{order.startup?.businessName || "—"}</td>
        <td>{order.waybillCode || "—"}</td><td><span className={"sp-order-status " + order.status.toLowerCase()}>{statusLabels[order.status] || order.status}</span></td>
        <td>{formatEtb(order.netAmountToPay)}</td><td>{formatOrderDate(order.dispatchedAt || order.createdAt)}</td><td>
          {order.status === "PLACED" ? <button className="sp-primary" disabled={busy} onClick={() => onAction(order.id, "dispatch")}>Dispatch</button>
            : order.status === "DISPATCHED_IN_TRANSIT" ? <button className="sp-outline" disabled={busy} onClick={() => onAction(order.id, "arrive")}>Mark Arrived</button>
            : order.status === "VERIFIED_AND_CLEARED" ? <Link className="sp-outline" to={`/supplier/settlements/${encodeURIComponent(order.id)}`}>View Settlement</Link>
            : <Link className="sp-outline" to={`/supplier/waybills/${encodeURIComponent(order.id)}`}>View Waybill</Link>}
        </td></tr>)}</tbody></table></div> : <p className="sd-muted">No pending orders right now. You will be notified when a beneficiary places an order using your products.</p>}
  </section>;
}

export default function SupplierDashboard() {
  const [params, setParams] = useSearchParams();
  const search = useDebouncedValue(params.get("search") || "");
  const productSearch = useDebouncedValue(params.get("productSearch") || "");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const { saveProduct, setNotice } = useSupplierWorkspace();
  const query = { days: params.get("days") || "30", from: params.get("from") || "", to: params.get("to") || "",
    status: params.get("status") || "", productStatus: params.get("productStatus") || "", search, productSearch };
  const key = JSON.stringify([query, revision]);
  const fetcher = useCallback(signal => getSupplierDashboard(JSON.parse(key)[0], signal), [key]);
  useEffect(() => {
    const controller = new AbortController();
    fetcher(controller.signal).then(data => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error: error.response?.data?.message || "Unable to load the dashboard. Please try again." }); });
    return () => controller.abort();
  }, [fetcher, key]);
  function update(values) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(values)) { if (value) next.set(name, value); else next.delete(name); }
    setParams(next, { replace: true });
  }
  async function act(id, action) {
    if (busy) return;
    setBusy(true);
    try {
      await (action === "dispatch" ? dispatchSupplierOrder(id) : markSupplierOrderArrived(id));
      setNotice("Order updated successfully."); setRevision(n => n + 1);
    } catch (error) { setNotice(error.response?.data?.message || "Unable to update order. Please try again."); }
    finally { setBusy(false); }
  }
  async function save(value) {
    await saveProduct(value, value.id);
    setEditor(null); setNotice("Product updated successfully."); setRevision(n => n + 1);
  }
  const current = result?.key === key ? result : null;
  const data = current?.data;
  return <div className="sp-page">
    <SupplierHeading title="Supplier Dashboard" description="Your business overview at a glance." icon={BarChart3}
      action={<DateFilter params={params} update={update} />} />
    <div className="sp-content sd-content">
      {!current && <DashboardSkeleton />}
      {current?.error && <div className="sp-panel sd-message" role="alert"><p>{current.error}</p><button className="sp-outline" onClick={() => setRevision(n => n + 1)}><RefreshCw size={16} />Retry</button></div>}
      {data && <>
        <Metrics inventory={data.inventory} operations={data.operations} />
        {!data.operations && <div className="sd-message" role="status">Order and settlement analytics are unavailable until the shared order workflow is integrated.</div>}
        {data.operations && <div className="sd-grid">
          <section className="sd-panel"><div className="sd-panel-heading"><h2><BarChart3 size={20} />Orders by Status</h2></div><OrderStatusChart counts={data.operations.ordersByStatus} /></section>
          <section className="sd-panel"><div className="sd-panel-heading"><h2><TrendingUp size={20} />Settlement Trend</h2></div><SettlementTrendChart points={data.operations.trend} /></section>
        </div>}
        <div className="sd-grid">
          <InventoryAlerts products={data.inventoryAlerts} params={params} update={update} onEdit={setEditor} />
          <section className="sd-panel sd-summary"><div className="sd-panel-heading"><h2><Wallet size={20} />Settlement Summary</h2><Link to="/supplier/settlements">View Details</Link></div>
            {data.operations ? <dl>{[["Total Settled Amount", formatEtb(data.operations.totalSettledValue)], ["Settled Orders", data.operations.settledOrders],
              ["Total Discount", formatEtb(data.operations.totalDiscountGiven)], ["Sales Value", formatEtb(data.operations.totalSalesValue)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
              : <p className="sd-muted">Settlement data is unavailable.</p>}
          </section>
        </div>
        {data.operations && <OperationalOrders orders={data.operations.orders} params={params} update={update} onAction={act} busy={busy} />}
      </>}
    </div>
    {editor && <ProductEditor product={editor} onClose={() => setEditor(null)} onSave={save} />}
  </div>;
}
