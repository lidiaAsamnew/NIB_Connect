import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Package, Search, ShoppingCart } from "lucide-react";
import AccessRestricted from "../../components/AccessRestricted";
import FormField from "../../components/FormField";
import { ModuleError } from "../../components/beneficiary/ModuleState";
import { CollectionSkeleton, CommerceEmpty, CommerceFrame, ProductPicture } from "../../components/beneficiary/OrderingUI";
import { useOrdering } from "../../context/OrderingContext";
import useBeneficiaryResource from "../../hooks/useBeneficiaryResource";
import { calculateLine, filterProducts, formatMoney } from "../../utils/ordering.js";

const PAGE_SIZE = 4;

export default function Products() {
  const { service, items } = useOrdering();
  const resource = useBeneficiaryResource(service.getProducts);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const filters = { search: params.get("search") ?? "", supplier: params.get("supplier") ?? "", category: params.get("category") ?? "", sort: params.get("sort") ?? "featured" };
  const products = resource.data ?? [];
  const matches = filterProducts(products, filters);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const requestedPage = Number(params.get("page"));
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(pageCount, requestedPage) : 1;
  const shown = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const suppliers = [...new Map(products.map((product) => [product.supplier.id, product.supplier])).values()];
  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))];
  const change = (field, value) => setParams((current) => { const next = new URLSearchParams(current); if (value) next.set(field, value); else next.delete(field); if (field !== "page") next.delete("page"); return next; }, { replace: true });

  if (resource.status === "forbidden") return <AccessRestricted />;
  return <CommerceFrame title="Our Products" description="Browse products from verified Tier-1 suppliers" action={items.length ? <Link to="/orders/new" className="w2-button"><ShoppingCart aria-hidden="true" />Review Order ({items.length})</Link> : null}>
    {resource.status === "loading" && <CollectionSkeleton label="Loading products" />}
    {resource.status === "error" && <ModuleError title="Could not load products" message={resource.error} onRetry={resource.retry} />}
    {resource.status === "ready" && <>
      <section className="w2-panel commerce-catalog">
        <div className="commerce-filters">
          <FormField id="productSearch" label="Search products" icon={Search} required={false} type="search" placeholder="Search products…" value={filters.search} onChange={(event) => change("search", event.target.value)} />
          <FormField id="productSupplier" label="Supplier" as="select" required={false} value={filters.supplier} onChange={(event) => change("supplier", event.target.value)}><option value="">All Suppliers</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</FormField>
          <FormField id="productCategory" label="Category" as="select" required={false} value={filters.category} onChange={(event) => change("category", event.target.value)}><option value="">All Categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</FormField>
          <FormField id="productSort" label="Sort by price" as="select" required={false} value={filters.sort} onChange={(event) => change("sort", event.target.value)}><option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></FormField>
        </div>
        {shown.length ? <div className="commerce-product-grid">{shown.map((product) => {
          const net = calculateLine(product, 1).netMinor;
          return <article className="commerce-product-card" key={product.id} aria-label={product.name}>
            <div className="commerce-product-photo"><ProductPicture product={product} />{product.discountPercent > 0 && <span className="commerce-discount-tag">{product.discountPercent}% OFF</span>}</div>
            <div className="commerce-product-copy"><h2>{product.name}</h2><p className="commerce-supplier">{product.supplier.name}</p><p className="commerce-description">{product.description}</p>
              <div className="commerce-price"><strong>{formatMoney(net, product.currency)}</strong>{product.discountPercent > 0 && <del>{formatMoney(product.unitPriceMinor, product.currency)}</del>}</div>
              <p className={`commerce-stock ${product.stock === 0 ? "commerce-stock--empty" : ""}`}><Package aria-hidden="true" />{product.stock > 0 ? `In Stock: ${product.stock}` : "Out of stock"}</p>
              <Link to={`/products/${product.id}`} state={{ fromCatalog: `${location.pathname}${location.search}` }} className="w2-button w2-button--secondary">View Details<ArrowRight aria-hidden="true" /></Link>
            </div>
          </article>;
        })}</div> : <CommerceEmpty title={products.length ? "No matching products" : "No products available"} message={products.length ? "Try a different search or clear your filters." : "Products from verified suppliers will appear here when they become available."} action="Clear filters" onAction={products.length ? () => setParams({}) : undefined} />}
      </section>
      {matches.length > 0 && <div className="commerce-pagination"><p role="status">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, matches.length)} of {matches.length} products</p><nav aria-label="Product pages"><button type="button" aria-label="Previous product page" disabled={page === 1} onClick={() => change("page", String(page - 1))}><ArrowLeft aria-hidden="true" /></button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button type="button" key={number} aria-label={`Product page ${number}`} aria-current={number === page ? "page" : undefined} onClick={() => change("page", String(number))}>{number}</button>)}<button type="button" aria-label="Next product page" disabled={page === pageCount} onClick={() => change("page", String(page + 1))}><ArrowRight aria-hidden="true" /></button></nav></div>}
    </>}
  </CommerceFrame>;
}
