import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Clock, Eye, FileText, Printer, RefreshCw, Search, ShieldCheck, Truck, Wallet } from "lucide-react";
import { LeafLogo, SupplierHeading } from "../../components/supplier/SupplierUI";
import useDebouncedValue from "../../hooks/useDebouncedValue";
import { getSettlement, listSettlements, settlementSummary } from "../../services/supplierSettlementsService";
import { formatEtb, formatOrderDate } from "../../utils/supplierOrderView";
import { isClearedSettlement, settlementPage } from "../../utils/supplierSettlementView";

function useSettlementResource(fetcher, revision) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetcher(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ fetcher, revision, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ fetcher, revision, error, status: error.response?.status });
    });
    return () => controller.abort();
  }, [fetcher, revision]);
  return result?.fetcher === fetcher && result.revision === revision ? result : { loading: true };
}

function ResourceMessage({ resource, retry, receipt = false }) {
  if (resource.loading) return <div className="sp-settlement-message" role="status">{receipt ? "Loading settlement receipt..." : "Loading settlement records..."}</div>;
  if (!resource.error) return null;
  const message = resource.status === 401 || resource.status === 403
    ? "You do not have access to these settlement records."
    : resource.error.response?.data?.message || (receipt ? "Unable to load this settlement receipt. Please try again." : "Unable to load settlements. Please try again.");
  return <div className="sp-settlement-message" role="alert"><p>{message}</p><button className="sp-outline" onClick={retry}><RefreshCw size={16} />Retry</button></div>;
}

function Summary({ data }) {
  return <div className="sp-settlement-stats">
    {[
      [Check, "Total Settled Amount", formatEtb(data.totalSettledAmount), "green"],
      [FileText, "Settled Orders", data.totalSettledOrders ?? "—", "blue"],
      [Clock, "Pending Handshake", data.pendingHandshakeOrders ?? "—", "orange"],
      [Truck, "In Transit", data.inTransitOrders ?? "—", "sky"],
    ].map(([Icon, label, value, color]) => <article key={label} className={color}><Icon size={25} /><div><span>{label}</span><strong>{value}</strong></div></article>)}
  </div>;
}

function SettlementCard({ record }) {
  return <article className="sp-settlement-row">
    <div className="sp-settlement-identity"><span><FileText size={24} /></span><div>
      <strong>{record.waybillCode || record.orderId}</strong>
      <p>{record.startupBusinessName || "—"}</p>
      <p><CalendarDays size={15} />{formatOrderDate(record.clearedAt)}</p>
    </div></div>
    <div className="sp-settlement-amount"><p>Net Settled: <strong>{formatEtb(record.netAmountToPay)}</strong></p><p>Reference: {record.settlementReference || "—"}</p></div>
    <span className="sp-settlement-badge"><Check size={15} />Cleared</span>
    <Link className="sp-outline" to={`/supplier/settlements/${encodeURIComponent(record.orderId)}`}><Eye size={16} />View Receipt</Link>
  </article>;
}

export function SupplierSettlements() {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") || "";
  const debounced = useDebouncedValue(search);
  const dateFrom = params.get("dateFrom") || "";
  const dateTo = params.get("dateTo") || "";
  const page = settlementPage(params.get("page"));
  const [revision, setRevision] = useState(0);
  const listFetcher = useCallback(signal => listSettlements({ page, limit: 10, search: debounced, dateFrom, dateTo }, signal), [page, debounced, dateFrom, dateTo]);
  const summaryFetcher = useCallback(signal => settlementSummary(signal), []);
  const list = useSettlementResource(listFetcher, revision);
  const summary = useSettlementResource(summaryFetcher, revision);
  const refresh = () => setRevision(n => n + 1);
  function update(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  }
  const pages = list.data?.meta?.totalPages || 1;
  const records = (list.data?.data || []).filter(isClearedSettlement);
  return <div className="sp-page">
    <SupplierHeading title="Supplier Settlements" description="View your settled orders and ledger information." icon={Wallet} />
    <div className="sp-content sp-settlements-content">
      <ResourceMessage resource={summary} retry={refresh} />
      {summary.data && <Summary data={summary.data} />}
      <div className="sp-settlement-filters">
        <label><CalendarDays size={18} />From <input type="date" aria-label="From cleared date" value={dateFrom} max={dateTo || undefined} onChange={e => update("dateFrom", e.target.value)} /></label>
        <label>To <input type="date" aria-label="To cleared date" value={dateTo} min={dateFrom || undefined} onChange={e => update("dateTo", e.target.value)} /></label>
        <label className="sp-settlement-search"><Search size={18} /><input aria-label="Search settlements" placeholder="Search by order ID or waybill..." value={search} onChange={e => update("search", e.target.value)} /></label>
        <button className="sp-primary" onClick={refresh}><RefreshCw size={16} />Refresh</button>
      </div>
      <ResourceMessage resource={list} retry={refresh} />
      {list.data && (records.length ? <div className="sp-settlement-list">{records.map(record => <SettlementCard key={record.orderId} record={record} />)}</div>
        : <div className="sp-settlement-message"><FileText size={28} /><h2>No settlements yet.</h2><p>Settlements appear after beneficiaries confirm delivery using the OTP handshake.</p></div>)}
      {list.data && pages > 1 && <nav className="sp-pagination" aria-label="Settlement pages">
        <button disabled={page <= 1} onClick={() => update("page", String(page - 1))} aria-label="Previous page"><ArrowLeft size={16} /></button>
        <span>Page {page} of {pages}</span>
        <button disabled={page >= pages} onClick={() => update("page", String(page + 1))} aria-label="Next page"><ArrowRight size={16} /></button>
      </nav>}
    </div>
  </div>;
}

function Facts({ items }) {
  return <dl className="sp-receipt-facts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>;
}

export function SettlementReceipt() {
  const { orderId } = useParams();
  const [revision, setRevision] = useState(0);
  const fetcher = useCallback(signal => getSettlement(orderId, signal), [orderId]);
  const resource = useSettlementResource(fetcher, revision);
  const record = resource.data;
  const transaction = record?.escrowTransaction;
  return <div className="sp-page">
    <SupplierHeading title="Settlement Receipt" description="Order settlement details and receipt." icon={FileText} />
    <div className="sp-content sp-settlements-content sp-receipt-content">
      <ResourceMessage resource={resource} retry={() => setRevision(n => n + 1)} receipt />
      {record && !isClearedSettlement(record) && <div className="sp-settlement-message" role="alert">Settlement is available only after beneficiary delivery handshake is verified.</div>}
      {isClearedSettlement(record) && <article className="sp-receipt sp-print-document">
        <header className="sp-receipt-header"><div className="sp-receipt-brand"><LeafLogo /><div><strong>NIB-Connect</strong><small>Transparent. Secure. Inclusive.</small></div></div>
          <div><h2>Settlement Receipt</h2><p>Transaction Reference: {record.settlementReference || "—"}</p></div>
        </header>
        {transaction?.status === "SUCCESS" && <div className="sp-receipt-success"><Check size={26} /><div><strong>Settlement Completed Successfully!</strong><p>This order has passed the delivery handshake. The escrow has been cleared and settlement has been credited to your supplier account.</p></div></div>}
        <div className="sp-receipt-parties">
          <section><h3>Supplier Information</h3><Facts items={[["Company Name", record.supplierCompanyName], ["TIN", record.supplierTin], ["Address", record.supplierAddress]]} /></section>
          <section><h3>Startup Information</h3><Facts items={[["Business Name", record.startupBusinessName], ["Region", record.startupRegion]]} /></section>
        </div>
        <section className="sp-receipt-section"><h3>Order Summary</h3><Facts items={[
          ["Order ID", record.orderId], ["Waybill Code", record.waybillCode], ["Order Status", record.status],
          ["Voucher Status", record.voucherStatus], ["Gross Amount", formatEtb(record.grossAmount)],
          ["Discount Applied", formatEtb(record.discountApplied)], ["Net Amount Settled", formatEtb(record.netAmountToPay)],
        ]} /></section>
        <section className="sp-receipt-section"><h3>Transaction Details</h3><Facts items={[
          ["Settlement Reference", record.settlementReference], ["Amount Credited", formatEtb(transaction?.amount)],
          ["Ledger Direction", transaction?.direction], ["Transaction Status", transaction?.status],
          ["Description", transaction?.description], ["Created Date", formatOrderDate(transaction?.createdAt)],
          ["Cleared Date", formatOrderDate(record.clearedAt)],
        ]} /></section>
        <footer className="sp-receipt-footer"><ShieldCheck size={26} />NIB-Connect Settlement System</footer>
      </article>}
      <div className="sp-print-controls"><Link className="sp-outline" to="/supplier/settlements"><ArrowLeft size={16} />Back to Settlements</Link>
        {isClearedSettlement(record) && <button className="sp-primary" onClick={() => window.print()}><Printer size={16} />Print Receipt</button>}</div>
    </div>
  </div>;
}
