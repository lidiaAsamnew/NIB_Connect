import { useCallback } from "react";
import { useParams } from "react-router-dom";
import { BadgeCheck, MapPin, Store } from "lucide-react";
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
  const { service } = useOrdering();
  const load = useCallback((options) => service.getOrder(id, options), [id, service]);
  const resource = useBeneficiaryResource(load);
  const order = resource.data;
  if (resource.status === "forbidden") return <AccessRestricted />;
  return <CommerceFrame title="Order Details" description="Review your items, voucher and order status" back={{ to: "/orders", label: "Back to My Orders" }}>
    {resource.status === "loading" && <CollectionSkeleton label="Loading order details" cards={false} />}
    {resource.status === "error" && <ModuleError title="Could not load order" message={resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && !order && <CommerceEmpty title="Order not found" message="This order is unavailable or does not belong to your account." to="/orders" action="Back to My Orders" />}
    {order && <>
      <div className="commerce-order-detail-grid">
        <section className="w2-panel commerce-order-overview"><h2>Order #{order.id}</h2><StatusBadge status={order.status} /><time dateTime={order.createdAt}>{formatOrderDate(order.createdAt, true)}</time><h3>Supplier Details</h3>{orderSuppliers(order).map((supplier) => <div className="commerce-supplier-details" key={supplier.id}><p><Store aria-hidden="true" /><strong>{supplier.name}</strong></p><p><BadgeCheck aria-hidden="true" />{supplier.verified && supplier.tier === 1 ? "Verified Tier-1 supplier" : "Verification unavailable"}</p>{supplier.location && <p><MapPin aria-hidden="true" />{supplier.location}</p>}</div>)}</section>
        <section className="w2-panel commerce-order-items"><h2>Order Items</h2><div>{order.items.map((item) => <article className="commerce-order-item" key={item.productId}><ProductPicture product={item} className="commerce-item-photo" alt="" /><div><h3>{item.name}</h3><p>{item.supplier.name}</p><p>Quantity: {item.quantity}</p><p>Unit price: {formatMoney(item.unitPriceMinor, order.currency)}</p><dl><div><dt>Line total</dt><dd>{formatMoney(item.grossMinor, order.currency)}</dd></div><div><dt>Discount ({item.discountPercent}%)</dt><dd>{formatMoney(item.discountMinor, order.currency)}</dd></div><div><dt>Net line total</dt><dd>{formatMoney(item.netMinor, order.currency)}</dd></div></dl></div></article>)}</div></section>
        <OrderTotals amounts={order} currency={order.currency} voucherId={order.voucherId} />
      </div>
      <OrderTimeline status={order.status} />
    </>}
  </CommerceFrame>;
}
