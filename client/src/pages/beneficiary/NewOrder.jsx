import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, LoaderCircle, Plus, Ticket, X } from "lucide-react";
import AccessRestricted from "../../components/AccessRestricted";
import FormField from "../../components/FormField";
import { ModuleError } from "../../components/beneficiary/ModuleState";
import { CollectionSkeleton, CommerceEmpty, CommerceFrame, OrderTotals, ProductPicture, QuantityControl } from "../../components/beneficiary/OrderingUI";
import { useOrdering } from "../../context/OrderingContext";
import useBeneficiaryResource from "../../hooks/useBeneficiaryResource";
import { getVoucherAvailability } from "../../utils/beneficiary.js";
import { calculatePreview, formatMoney, parseQuantity, validateOrder } from "../../utils/ordering.js";

const EMPTY = [];

export default function NewOrder() {
  const { service, items, setQuantity, removeProduct, clearOrder, notify } = useOrdering();
  const resource = useBeneficiaryResource(service.getPlacementData);
  const [voucherId, setVoucherId] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const pending = useRef(null);
  const navigate = useNavigate();
  const products = resource.data?.products ?? EMPTY;
  const vouchers = resource.data?.vouchers ?? EMPTY;
  const voucher = vouchers.find((entry) => entry.id === voucherId);
  const amounts = calculatePreview(items, products, voucher);
  const invalidPreview = amounts.lines.some((line) => !line.amountsValid);
  const currency = voucher?.currency ?? amounts.lines[0]?.product?.currency;

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const nextExpiry = vouchers.map((entry) => entry.expiryDate ? Date.parse(entry.expiryDate) : null).filter((expiry) => expiry !== null && expiry > now).sort((left, right) => left - right)[0];
    const delay = nextExpiry === undefined ? 30000 : Math.min(30000, Math.max(1, nextExpiry - Date.now() + 1));
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [vouchers, now]);

  const submit = async (event) => {
    event.preventDefault();
    if (pending.current) return;
    const validation = validateOrder(items, products, voucher);
    setErrors(validation);
    setSaveError("");
    if (Object.keys(validation).length) {
      const field = items.find((item) => validation[item.productId]);
      document.getElementById(field ? `quantity-${field.productId}` : "orderVoucher")?.focus();
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    try {
      // This draft contains only the assignment's voucher/item identifiers and quantities.
      // The provider maps it to the actual wire request after backend confirmation.
      const order = await service.placeOrder({ voucherId, items: items.map((item) => ({ productId: item.productId, quantity: parseQuantity(item.quantity) })) }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      clearOrder();
      notify("Order placed successfully. Your voucher has been committed to this order.");
      navigate(`/orders/${encodeURIComponent(order.id)}`, { replace: true });
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = resource.reportError(error, true);
        setSaveError(message ?? "");
        if (message) notify(message, "error");
      }
    } finally {
      if (!controller.signal.aborted) setSaving(false);
      if (pending.current === controller) pending.current = null;
    }
  };

  if (resource.status === "forbidden") return <AccessRestricted />;
  return <CommerceFrame title="Place Your Order" description="Select products, choose a voucher and review your order" back={{ to: "/products", label: "Back to Products" }}>
    {resource.status === "loading" && <CollectionSkeleton label="Loading order form" cards={false} />}
    {resource.status === "error" && <ModuleError title="Could not load your order form" message={resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && (items.length ? <form onSubmit={submit} noValidate aria-busy={saving} className="commerce-order-form">
      {saveError && <p className="w2-form-error commerce-order-error" role="alert">{saveError} Your selected products and quantities are preserved.</p>}
      {errors.items && <p className="w2-form-error commerce-order-error" role="alert">{errors.items}</p>}
      <section className="w2-panel commerce-selected-products">
        <div className="commerce-section-heading"><h2>Selected Products</h2><Link className="commerce-text-link" to="/products"><Plus aria-hidden="true" />Add products</Link></div>
        <fieldset disabled={saving}>
          <legend className="sr-only">Order products and voucher</legend>
          <div className="commerce-selected-list">{amounts.lines.map((line) => <article className="commerce-selected-line" key={line.productId} aria-label={`Selected ${line.product?.name ?? "unavailable product"}`}>
            <ProductPicture product={line.product} className="commerce-item-photo" alt="" />
            <div className="commerce-selected-copy"><h3>{line.product?.name ?? "Unavailable product"}</h3><p>{line.product?.supplier.name}</p><p>{line.product ? formatMoney(line.product.unitPriceMinor, line.product.currency) : "Price unavailable"} × {line.quantity ?? "—"}</p></div>
            <button type="button" className="commerce-remove" aria-label={`Remove ${line.product?.name ?? "unavailable product"}`} onClick={() => { removeProduct(line.productId); setErrors({}); setSaveError(""); }}><X aria-hidden="true" /></button>
            <QuantityControl id={`quantity-${line.productId}`} name={line.product?.name ?? "unavailable product"} value={items.find((item) => item.productId === line.productId).quantity} max={line.product?.stock ?? 0} disabled={saving || !line.product} error={errors[line.productId]} onChange={(quantity) => { setQuantity(line.productId, quantity); setErrors((previous) => ({ ...previous, [line.productId]: undefined, voucher: undefined })); setSaveError(""); }} />
            <strong className="commerce-line-total">{line.amountsValid ? formatMoney(line.grossMinor, line.product.currency) : "—"}</strong>
          </article>)}</div>
          <div className="commerce-voucher-select"><FormField id="orderVoucher" label="Select Voucher" as="select" icon={Ticket} value={voucherId} error={errors.voucher} onChange={(event) => { setVoucherId(event.target.value); setErrors((previous) => ({ ...previous, voucher: undefined })); setSaveError(""); }}>
            <option value="">Choose an available voucher</option>
            {vouchers.map((entry) => {
              const availability = getVoucherAvailability(entry.status, entry.expiryDate, now);
              const label = availability.usable ? "Available" : availability.expired ? "Expired" : entry.status === "COMMITTED_TO_ORDER" ? "Committed" : entry.status === "REDEEMED_AND_SETTLED" ? "Settled" : "Unavailable";
              return <option key={entry.id} value={entry.id} disabled={!availability.usable}>{entry.id} – {formatMoney(entry.balanceMinor, entry.currency)} ({label})</option>;
            })}
          </FormField>
          {!vouchers.some((entry) => getVoucherAvailability(entry.status, entry.expiryDate, now).usable) && <p className="commerce-summary-note">No voucher is available for a new order. Allocated, unexpired vouchers will appear here when available.</p>}
          </div>
        </fieldset>
      </section>
      <OrderTotals amounts={amounts} currency={currency} preview invalid={invalidPreview} />
      <div className="commerce-order-actions"><Link className="w2-button w2-button--secondary" to="/products" aria-disabled={saving} onClick={(event) => { if (saving) event.preventDefault(); }}>Cancel</Link><button type="submit" className="w2-button" disabled={saving}>{saving ? <LoaderCircle aria-hidden="true" className="w2-spin" /> : <ArrowRight aria-hidden="true" />}{saving ? "Placing Order…" : "Place Order"}</button></div>
    </form> : <CommerceEmpty title="Your order is empty" message="Browse the catalog and add one or more products to start your order." to="/products" action="Browse Products" />)}
  </CommerceFrame>;
}
