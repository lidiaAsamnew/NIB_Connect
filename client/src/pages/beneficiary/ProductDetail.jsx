import { useCallback, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Package, ShoppingCart, Store } from "lucide-react";
import AccessRestricted from "../../components/AccessRestricted";
import { ModuleError } from "../../components/beneficiary/ModuleState";
import { CollectionSkeleton, CommerceEmpty, CommerceFrame, ProductGallery, ProductHighlights, QuantityControl } from "../../components/beneficiary/OrderingUI";
import { useOrdering } from "../../context/OrderingContext";
import useBeneficiaryResource from "../../hooks/useBeneficiaryResource";
import { calculateLine, formatMoney, parseQuantity } from "../../utils/ordering.js";

export default function ProductDetail() {
  const { id } = useParams();
  return <ProductDetailContent key={id} id={id} />;
}

function ProductDetailContent({ id }) {
  const { service, addProduct, notify } = useOrdering();
  const load = useCallback((options) => service.getProduct(id, options), [id, service]);
  const resource = useBeneficiaryResource(load);
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const product = resource.data;
  const from = location.state?.fromCatalog;
  const back = typeof from === "string" && (from === "/products" || from.startsWith("/products?")) ? from : "/products";
  const add = () => {
    try {
      if (!parseQuantity(quantity)) throw new Error("Enter a whole-number quantity of at least 1.");
      addProduct(product, quantity);
      navigate("/orders/new");
    } catch (failure) { setError(failure.message); notify(failure.message, "error"); document.getElementById("detailQuantity")?.focus(); }
  };
  if (resource.status === "forbidden") return <AccessRestricted />;
  return <CommerceFrame title="Product Details" description="Choose products for your business" back={{ to: back, label: "Back to Catalog" }}>
    {resource.status === "loading" && <CollectionSkeleton label="Loading product details" cards={false} />}
    {resource.status === "error" && <ModuleError title="Could not load product" message={resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && !product && <CommerceEmpty title="Product unavailable" message="This product is no longer available from a verified supplier. Browse the catalog for another item." to="/products" action="Back to Products" />}
    {product && <section className="w2-panel commerce-product-detail">
      <ProductGallery product={product} />
      <div className="commerce-detail-copy">
        <div className="commerce-detail-title"><h2>{product.name}</h2>{product.discountPercent > 0 && <span className="commerce-discount-tag">{product.discountPercent}% OFF</span>}</div>
        <p className="commerce-detail-supplier"><Store aria-hidden="true" />{product.supplier.name}</p>
        <p className="commerce-detail-description">{product.description}</p>
        <p className={`commerce-stock ${product.stock === 0 ? "commerce-stock--empty" : ""}`}><Package aria-hidden="true" />{product.stock > 0 ? `In Stock: ${product.stock}` : "Out of stock"}</p>
        <dl className="commerce-product-facts"><div><dt>Unit price</dt><dd>{formatMoney(product.unitPriceMinor, product.currency)}</dd></div><div><dt>Discount rate</dt><dd>{product.discountPercent}%</dd></div><div><dt>Category</dt><dd>{product.category || "Not provided"}</dd></div></dl>
        <p className="commerce-detail-net">Estimated net price <strong>{formatMoney(calculateLine(product, 1).netMinor, product.currency)}</strong></p>
        {product.discountPercent > 0 && <p className="commerce-saving">You save {formatMoney(calculateLine(product, 1).discountMinor, product.currency)} ({product.discountPercent}%) per unit</p>}
        <div className="commerce-detail-quantity"><label htmlFor="detailQuantity">Quantity</label><QuantityControl id="detailQuantity" name={product.name} value={quantity} onChange={(value) => { setQuantity(value); setError(""); }} max={product.stock} disabled={product.stock === 0} error={error} /></div>
        <button type="button" className="w2-button commerce-add-order" onClick={add} disabled={product.stock === 0}><ShoppingCart aria-hidden="true" />{product.stock === 0 ? "Out of stock" : "Add to Order"}</button>
      </div>
      <ProductHighlights highlights={product.highlights} />
    </section>}
  </CommerceFrame>;
}
