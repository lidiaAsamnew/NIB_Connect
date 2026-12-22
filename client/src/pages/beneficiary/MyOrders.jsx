import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import AccessRestricted from "../../components/AccessRestricted";
import FormField from "../../components/FormField";
import StatusBadge from "../../components/StatusBadge";
import { ModuleError } from "../../components/beneficiary/ModuleState";
import { CollectionSkeleton, CommerceEmpty, CommerceFrame } from "../../components/beneficiary/OrderingUI";
import { useOrdering } from "../../context/OrderingContext";
import useBeneficiaryResource from "../../hooks/useBeneficiaryResource";
import { formatMoney, formatOrderDate, ORDER_STATUSES, orderSuppliers } from "../../utils/ordering.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";

const labels = { PLACED: "Placed", DISPATCHED_IN_TRANSIT: "Dispatched", DELIVERED_PENDING_HANDSHAKE: "Delivered, pending OTP", VERIFIED_AND_CLEARED: "Cleared" };
const PAGE_SIZE = 10;

export default function MyOrders() {
  const { service } = useOrdering();
  const resource = useBeneficiaryResource(service.getOrders);
  const [params, setParams] = useSearchParams();
  const search = params.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const status = params.get("status") ?? "";
  const orders = resource.data ?? [];
  const matches = orders.filter((order) => (!status || status === order.status) && `${order.id} ${orderSuppliers(order).map((supplier) => supplier.name).join(" ")}`.toLocaleLowerCase().includes(debouncedSearch.trim().toLocaleLowerCase())).sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  const requestedPage = Number(params.get("page"));
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1;
  const shown = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const change = useCallback((key, value) => setParams((current) => { const next = new URLSearchParams(current); if (value) next.set(key, value); else next.delete(key); if (key !== "page") next.delete("page"); return next; }, { replace: true }), [setParams]);
  useEffect(() => { if (debouncedSearch !== search) change("search", debouncedSearch); }, [change, debouncedSearch, search]);
  if (resource.status === "forbidden") return <AccessRestricted />;
  return <CommerceFrame title="My Orders" description="Track your orders and their status" action={<Link className="w2-button" to="/products"><Plus aria-hidden="true" />New Order</Link>}>
    {resource.status === "loading" && <CollectionSkeleton label="Loading your orders" cards={false} />}
    {resource.status === "error" && <ModuleError title="Could not load your orders" message={resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && <>
      <div className="commerce-orders-filters"><FormField id="orderSearch" label="Search orders" type="search" icon={Search} required={false} placeholder="Search orders…" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><FormField id="orderStatus" label="Order status" as="select" required={false} value={status} onChange={(event) => change("status", event.target.value)}><option value="">All statuses</option>{ORDER_STATUSES.map((value) => <option key={value} value={value}>{labels[value]}</option>)}</FormField></div>
      {shown.length ? <><div className="w2-panel commerce-orders-table"><table><caption className="sr-only">Orders belonging to the signed-in beneficiary</caption><thead><tr>{["Order ID", "Supplier", "Gross Amount", "Discount", "Net Amount", "Status", "Date"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{shown.map((order) => <tr key={order.id}>
        <td data-label="Order ID"><Link to={`/orders/${encodeURIComponent(order.id)}`} className="commerce-order-link">{order.id}</Link></td>
        <td data-label="Supplier">{orderSuppliers(order).map((supplier) => supplier.name).join(", ")}</td>
        <td data-label="Gross Amount">{formatMoney(order.grossMinor, order.currency)}</td><td data-label="Discount">{formatMoney(order.discountMinor, order.currency)}</td><td data-label="Net Amount"><strong>{formatMoney(order.netMinor, order.currency)}</strong></td>
        <td data-label="Status"><StatusBadge status={order.status} /></td><td data-label="Date"><time dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time></td>
      </tr>)}</tbody></table></div>{matches.length > 0 && <div className="commerce-pagination"><p role="status">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, matches.length)} of {matches.length} orders</p><nav aria-label="Order pages"><button type="button" aria-label="Previous order page" disabled={page === 1} onClick={() => change("page", String(page - 1))}>‹</button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button type="button" key={number} aria-label={`Order page ${number}`} aria-current={number === page ? "page" : undefined} onClick={() => change("page", String(number))}>{number}</button>)}<button type="button" aria-label="Next order page" disabled={page === pageCount} onClick={() => change("page", String(page + 1))}>›</button></nav></div>}</> : <CommerceEmpty title={orders.length ? "No matching orders" : "No orders yet"} message={orders.length ? "Try another order ID or supplier, or clear the status filter." : "Place your first order with an allocated voucher, then track it here."} to={orders.length ? undefined : "/products"} action={orders.length ? "Clear filters" : "Browse Products"} onAction={orders.length ? () => setParams({}) : undefined} />}
    </>}
  </CommerceFrame>;
}
