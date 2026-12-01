import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, CircleCheck, Info, Minus, Package, Plus, Ticket } from "lucide-react";
import { fertilizerDetail, orderingLeaves, productFertilizer, productIrrigation, productSeeds, productTools } from "../../assets";
import { useOrdering } from "../../context/OrderingContext";
import { formatMoney, ORDER_STATUSES, parseQuantity } from "../../utils/ordering.js";
import PageHeader from "./PageHeader";

const images = { fertilizer: productFertilizer, seeds: productSeeds, irrigation: productIrrigation, tools: productTools };

export function ProductPicture({ product, className = "", alt }) {
  const compactFertilizer = className.includes("commerce-item-photo") && (product?.id === "demo-product-fertilizer" || product?.productId === "demo-product-fertilizer");
  const src = product?.imageUrl ?? (compactFertilizer ? fertilizerDetail : images[product?.imageKey]);
  return src ? <img src={src} alt={alt ?? product.name} className={className} loading="lazy" /> : <span className={`commerce-image-placeholder ${className}`}><Package aria-hidden="true" /><span className="sr-only">Product image unavailable</span></span>;
}

export function ProductGallery({ product }) {
  const [selected, setSelected] = useState(0);
  const gallery = product.id === "demo-product-fertilizer" ? [
    { src: fertilizerDetail, label: "Packaged fertilizer" },
    { src: productFertilizer, label: "Garden photo" },
    { src: orderingLeaves, label: "Plant illustration" },
  ] : [{ src: product.imageUrl ?? images[product.imageKey], label: product.name }];
  return <div className="commerce-gallery"><div className="commerce-detail-photo">{gallery[selected]?.src ? <img src={gallery[selected].src} alt={gallery[selected].label} /> : <ProductPicture product={product} />}</div>{gallery.length > 1 && <div className="commerce-thumbnails">{gallery.map((entry, index) => <button type="button" key={entry.label} aria-label={`View ${entry.label.toLowerCase()}`} aria-pressed={selected === index} onClick={() => setSelected(index)}><img src={entry.src} alt="" /></button>)}</div>}</div>;
}

export function CommerceFrame({ title, description, back, action, children }) {
  const { isDemo } = useOrdering();
  return (
    <div className="w2-page commerce-page">
      {back && <Link to={back.to} className="commerce-back"><ArrowLeft aria-hidden="true" />{back.label}</Link>}
      <PageHeader title={title} description={description} action={action} />
      {isDemo && <div className="commerce-demo-note" role="note"><Info aria-hidden="true" /><p><strong>Demo preview.</strong> Products, vouchers and orders are samples. Changes stay in this tab.</p></div>}
      {children}
    </div>
  );
}

export function QuantityControl({ id, name, value, onChange, max, disabled = false, error }) {
  const quantity = parseQuantity(value);
  return (
    <div className="commerce-quantity-field">
      <div className="commerce-quantity">
        <button type="button" aria-label={`Decrease quantity for ${name}`} disabled={disabled || quantity === 1} onClick={() => onChange(String(Math.max(1, (quantity ?? 2) - 1)))}><Minus aria-hidden="true" /></button>
        <input id={id} type="number" inputMode="numeric" min="1" max={max} step="1" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} aria-label={`Quantity for ${name}`} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
        <button type="button" aria-label={`Increase quantity for ${name}`} disabled={disabled || (quantity !== null && quantity >= max)} onClick={() => onChange(String((quantity ?? 0) + 1))}><Plus aria-hidden="true" /></button>
      </div>
      {error && <p id={`${id}-error`} className="w2-validation-error">{error}</p>}
    </div>
  );
}

export function CollectionSkeleton({ label, cards = true }) {
  return <div role="status" aria-label={label} aria-busy="true" className={cards ? "commerce-product-grid" : "w2-panel commerce-loading-panel"}>
    <span className="sr-only">{label}…</span>
    {(cards ? [0, 1, 2, 3] : [0]).map((index) => <div key={index} className={cards ? "w2-panel commerce-card-skeleton" : "w2-skeleton-lines"} aria-hidden="true"><span className="w2-skeleton commerce-skeleton-image" /><span className="w2-skeleton w2-skeleton--heading" /><span className="w2-skeleton" /><span className="w2-skeleton w2-skeleton--short" /></div>)}
  </div>;
}

export function CommerceEmpty({ title, message, to, action, onAction }) {
  return <section className="w2-panel w2-empty-state"><span className="w2-state-icon"><Package aria-hidden="true" /></span><h2>{title}</h2><p>{message}</p>{to ? <Link className="w2-button" to={to}>{action}</Link> : onAction && <button type="button" className="w2-button" onClick={onAction}>{action}</button>}</section>;
}

export function OrderTotals({ amounts, currency, voucherId, preview = false, invalid = false }) {
  return <section className="w2-panel commerce-order-summary">
    <h2>Order Summary</h2>
    <dl className="commerce-totals">
      <div><dt>Gross Amount</dt><dd>{invalid ? "—" : formatMoney(amounts.grossMinor, currency)}</dd></div>
      <div className="commerce-discount"><dt>Supplier Discount Applied</dt><dd>{invalid ? "—" : `−${formatMoney(amounts.discountMinor, currency)}`}</dd></div>
      <div className="commerce-net"><dt>{preview ? "Net Amount to Pay" : "Net Amount"}</dt><dd>{invalid ? "—" : formatMoney(amounts.netMinor, currency)}</dd></div>
      {voucherId && !preview && <div><dt>Voucher Used</dt><dd>{voucherId}</dd></div>}
    </dl>
    {preview && <>
      <div className="commerce-voucher-balances">
        <div><Ticket aria-hidden="true" /><div><p>Selected Voucher Balance</p><strong>{formatMoney(amounts.balanceMinor, currency)}</strong></div></div>
        <div className={amounts.remainingMinor < 0 ? "commerce-balance-error" : ""}><Package aria-hidden="true" /><div><p>Remaining Voucher Balance after Order</p><strong>{invalid ? "—" : formatMoney(amounts.remainingMinor, currency)}</strong></div></div>
      </div>
      <p className="commerce-summary-note">{invalid ? "Enter valid quantities to see your totals." : "Estimated totals. Final prices, stock and voucher eligibility must be confirmed when your order is placed."}</p>
    </>}
  </section>;
}

export function OrderTimeline({ status }) {
  const reached = ORDER_STATUSES.indexOf(status);
  const labels = ["Order placed", "Dispatched", "Delivery", "Delivery handshake"];
  return <section className="w2-panel commerce-timeline"><h2>Order Timeline</h2><ol>{labels.map((label, index) => <li key={label} className={index <= reached ? "commerce-step-complete" : ""} aria-current={index === reached ? "step" : undefined}><span>{index <= reached ? <CircleCheck aria-hidden="true" /> : <span className="commerce-step-circle" />}</span><strong>{label}</strong><p>{index <= reached ? "Status reached" : "Pending update"}</p></li>)}</ol><p className="commerce-summary-note">{status === "DELIVERED_PENDING_HANDSHAKE" ? "Enter the delivery OTP above to complete the handshake and clear this order." : status === "VERIFIED_AND_CLEARED" ? "Delivery has been verified and the voucher settlement recorded." : "Dispatch and delivery updates will appear here."}</p></section>;
}

export function ProductHighlights({ highlights }) {
  return highlights?.length ? <aside className="commerce-highlights"><h2>Product Highlights</h2><ul>{highlights.map((highlight) => <li key={highlight}><Check aria-hidden="true" />{highlight}</li>)}</ul></aside> : null;
}
