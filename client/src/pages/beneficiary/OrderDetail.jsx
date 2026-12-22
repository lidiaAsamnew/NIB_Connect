import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, CheckCircle2, Clock3, MapPin, RefreshCw, ShieldCheck, Store } from "lucide-react";
import AccessRestricted from "../../components/AccessRestricted";
import StatusBadge from "../../components/StatusBadge";
import { ModuleError } from "../../components/beneficiary/ModuleState";
import { CollectionSkeleton, CommerceEmpty, CommerceFrame, OrderTimeline, OrderTotals, ProductPicture } from "../../components/beneficiary/OrderingUI";
import { useOrdering } from "../../context/OrderingContext";
import useBeneficiaryResource from "../../hooks/useBeneficiaryResource";
import { formatMoney, formatOrderDate, orderSuppliers } from "../../utils/ordering.js";

export default function OrderDetail() {
  const { id } = useParams();
  return <OrderDetailContent key={id} id={id} />;
}

function OrderDetailContent({ id }) {
  const { service, isDemo } = useOrdering();
  const load = useCallback((options) => service.getOrder(id, options), [id, service]);
  const resource = useBeneficiaryResource(load);
  const order = resource.data;
  const [otp, setOtp] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const expiry = order?.otpExpiresAt ?? order?.otpExpiresAtUtc ?? null;

  useEffect(() => {
    if (!expiry || !Number.isFinite(Date.parse(expiry))) return undefined;
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((Date.parse(expiry) - Date.now()) / 1000)));
    const initialUpdate = setTimeout(update, 0);
    const timer = setInterval(update, 1000);
    return () => { clearTimeout(initialUpdate); clearInterval(timer); };
  }, [expiry]);

  const confirm = async (event) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp) || submitting || order?.status !== "DELIVERED_PENDING_HANDSHAKE") return;
    setSubmitting(true);
    setConfirmError("");
    try {
      const result = await service.confirmDelivery(id, otp);
      let refreshed = null;
      try { refreshed = await service.getOrder(id); } catch { /* The confirmed result still provides the receipt state. */ }
      const updatedOrder = result.order ?? result.updatedOrder ?? refreshed ?? { ...order, status: "VERIFIED_AND_CLEARED", voucherStatus: "REDEEMED_AND_SETTLED" };
      setReceipt(result.receipt ?? result.clearingReceipt ?? result);
      resource.replaceData({ ...updatedOrder, voucherStatus: updatedOrder.voucherStatus ?? "REDEEMED_AND_SETTLED" });
      setOtp("");
      setSecondsLeft(null);
    } catch (error) {
      if ([401, 403].includes(error?.response?.status)) { resource.reportError(error); return; }
      const message = error?.message;
      if (message === "INVALID_OTP") setConfirmError("Invalid OTP. The code you entered is incorrect. Please try again.");
      else if (message === "OTP_EXPIRED") setConfirmError("OTP expired. Please request a new code through your registered phone channel.");
      else if (message?.toLowerCase().includes("already") && message?.toLowerCase().includes("cleared")) {
        try { resource.replaceData(await service.getOrder(id)); } catch { resource.replaceData({ ...order, status: "VERIFIED_AND_CLEARED", voucherStatus: "REDEEMED_AND_SETTLED" }); }
        setConfirmError("This order has already been verified and cleared.");
      } else setConfirmError(message || "Delivery confirmation is not available yet. Please try again.");
    } finally { setSubmitting(false); }
  };

  if (resource.status === "forbidden") return <AccessRestricted />;
  return <CommerceFrame title="Order Details" description="Review your items, voucher and order status" back={{ to: "/orders", label: "Back to My Orders" }}>
    {resource.status === "loading" && <CollectionSkeleton label="Loading order details" cards={false} />}
    {resource.status === "error" && <ModuleError title="Could not load order" message={resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && !order && <CommerceEmpty title="Order not found" message="This order is unavailable or does not belong to your account." to="/orders" action="Back to My Orders" />}
    {order && <>
      <div className="commerce-order-state"><StatusBadge status={order.status} /></div>
      <div className="commerce-order-detail-grid">
        <section className="w2-panel commerce-order-overview"><h2>Order #{order.id}</h2><time dateTime={order.createdAt}>{formatOrderDate(order.createdAt, true)}</time><h3>Supplier Details</h3>{orderSuppliers(order).map((supplier) => <div className="commerce-supplier-details" key={supplier.id}><p><Store aria-hidden="true" /><strong>{supplier.name}</strong></p><p><BadgeCheck aria-hidden="true" />{supplier.verified && supplier.tier === 1 ? "Verified Tier-1 supplier" : "Verification unavailable"}</p>{supplier.location && <p><MapPin aria-hidden="true" />{supplier.location}</p>}</div>)}{order.voucherStatus && <p className="commerce-voucher-status">Voucher status <StatusBadge status={order.voucherStatus} /></p>}</section>
        <section className="w2-panel commerce-order-items"><h2>Order Items</h2><div>{order.items.map((item) => <article className="commerce-order-item" key={item.productId}><ProductPicture product={item} className="commerce-item-photo" alt="" /><div><h3>{item.name}</h3><p>{item.supplier.name}</p><p>Quantity: {item.quantity}</p><p>Unit price: {formatMoney(item.unitPriceMinor, order.currency)}</p><dl><div><dt>Line total</dt><dd>{formatMoney(item.grossMinor, order.currency)}</dd></div><div><dt>Discount ({item.discountPercent}%)</dt><dd>{formatMoney(item.discountMinor, order.currency)}</dd></div><div><dt>Net line total</dt><dd>{formatMoney(item.netMinor, order.currency)}</dd></div></dl></div></article>)}</div></section>
        <OrderTotals amounts={order} currency={order.currency} voucherId={order.voucherId} />
      </div>

      {order.status === "DELIVERED_PENDING_HANDSHAKE" && <section className="w2-panel commerce-otp-panel" aria-labelledby="confirm-delivery-title">
        <div className="commerce-otp-heading"><span><ShieldCheck aria-hidden="true" /></span><div><h2 id="confirm-delivery-title">Confirm Delivery</h2><p>Enter the 6-digit OTP sent to your registered phone number.</p></div></div>
        {isDemo && <p className="commerce-otp-demo" role="note">Demo only: enter <strong>123456</strong> to simulate success, <strong>000000</strong> for invalid OTP, or <strong>999999</strong> for expired OTP. No real delivery is verified.</p>}
        <form onSubmit={confirm}>
          <label htmlFor="delivery-otp" className="sr-only">6-digit delivery OTP</label>
          <input id="delivery-otp" className="commerce-otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(event) => { setOtp(event.target.value.replace(/\D/g, "").slice(0, 6)); setConfirmError(""); }} aria-invalid={Boolean(confirmError)} aria-describedby={confirmError ? "delivery-otp-error" : undefined} disabled={submitting} placeholder="Enter 6-digit OTP" required />
          {secondsLeft !== null && <p className={`commerce-otp-expiry ${secondsLeft === 0 ? "is-expired" : ""}`}><Clock3 aria-hidden="true" />{secondsLeft === 0 ? "OTP has expired" : `OTP expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`}</p>}
          {confirmError && <div id="delivery-otp-error" className="commerce-otp-error" role="alert"><strong>{confirmError.startsWith("Invalid") ? "Invalid OTP" : confirmError.startsWith("OTP expired") ? "OTP Expired" : "Delivery confirmation unavailable"}</strong><p>{confirmError}</p></div>}
          <button className="w2-button commerce-confirm-button" type="submit" disabled={otp.length !== 6 || submitting || secondsLeft === 0}>{submitting ? "Confirming…" : <><CheckCircle2 aria-hidden="true" />Confirm Delivery</>}</button>
        </form>
      </section>}

      {order.status === "VERIFIED_AND_CLEARED" && <ClearingReceipt order={order} receipt={receipt ?? order.receipt ?? order.clearingReceipt} />}
      <OrderTimeline status={order.status} />
    </>}
  </CommerceFrame>;
}

function ClearingReceipt({ order, receipt = {} }) {
  const suppliers = orderSuppliers(order).map((supplier) => supplier.name).join(", ");
  const rows = [
    ["Order ID", receipt.orderId ?? order.id],
    ["Supplier", receipt.supplierName ?? (suppliers || "Not provided")],
    ["Startup Business", receipt.startupBusinessName ?? receipt.businessName ?? "Not provided"],
    ["Gross Amount", formatMoney(receipt.grossMinor ?? order.grossMinor, order.currency)],
    ["Discount Applied", formatMoney(receipt.discountMinor ?? order.discountMinor, order.currency)],
    ["Net Amount Cleared", formatMoney(receipt.netMinor ?? order.netMinor, order.currency)],
    ["Voucher ID", receipt.voucherId ?? order.voucherId ?? "Not provided"],
    ["Voucher Status", receipt.voucherStatus ?? order.voucherStatus ?? "REDEEMED_AND_SETTLED"],
    ["Order Status", receipt.orderStatus ?? order.status],
    ["Clearing Reference / Transaction ID", receipt.clearingReference ?? receipt.transactionId ?? order.clearingReference ?? "Not provided"],
    ["Cleared Date", formatOrderDate(receipt.clearedAt ?? receipt.clearedDate ?? order.clearedAt, true)],
  ];
  return <section className="w2-panel commerce-clearing-receipt" aria-labelledby="receipt-title"><div className="commerce-receipt-success"><CheckCircle2 aria-hidden="true" /><h2 id="receipt-title">Delivery Handshake Successful!</h2><p>The escrow has been cleared and the supplier settlement has been recorded.</p></div><div className="commerce-receipt-heading"><h3>Clearing Receipt</h3><StatusBadge status="VERIFIED_AND_CLEARED" /></div><dl className="commerce-receipt-grid">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><Link to="/orders" className="w2-button commerce-receipt-orders"><RefreshCw aria-hidden="true" />View My Orders</Link></section>;
}
