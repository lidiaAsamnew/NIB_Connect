import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Ban, Box, Check, Package, Pencil, Plus, Search, Tag } from "lucide-react";
import { SupplierHeading, SupplierModal } from "../../components/supplier/SupplierUI";
import ProductArtwork from "../../components/supplier/ProductArtwork";
import { useSupplierWorkspace } from "../../context/useSupplierWorkspace";

const pageSize = 6;
const emptyProduct = { name: "", description: "", unitPrice: "", stockQuantity: "", isActive: true, image: "other" };
const priceFormat = new Intl.NumberFormat("en-ET", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ProductEditor({ product, onClose, onSave }) {
  const [values, setValues] = useState(product ? { ...product, description: product.description || "" } : emptyProduct);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const change = (key, value) => setValues(current => ({ ...current, [key]: value }));
  async function submit(event) {
    event.preventDefault();
    const next = {};
    if (!values.name.trim()) next.name = "Product name is required.";
    if (!values.unitPrice || !Number.isFinite(Number(values.unitPrice)) || Number(values.unitPrice) <= 0) next.unitPrice = "Enter a price greater than zero.";
    if (values.stockQuantity === "" || !Number.isInteger(Number(values.stockQuantity)) || Number(values.stockQuantity) < 0) next.stockQuantity = "Enter a whole number of zero or more.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try { await onSave({ ...values, name: values.name.trim(), unitPrice: Number(values.unitPrice), stockQuantity: Number(values.stockQuantity) }); }
    catch (error) { setErrors({ ...Object.fromEntries((error.response?.data?.errors || []).map(item => [item.field, item.message])), general: error.response?.data?.message || "Failed to save product. Please try again." }); }
    finally { setSaving(false); }
  }
  return <SupplierModal title={product ? "Edit Product" : "Add Product"} onClose={onClose}>
    <form className="sp-form" noValidate onSubmit={submit}>
      <label className="sp-field"><span>Product Name</span><input value={values.name} onChange={e => change("name", e.target.value)} aria-invalid={!!errors.name} />{errors.name && <small className="sp-error">{errors.name}</small>}</label>
      <label className="sp-field"><span>Description</span><textarea rows="3" value={values.description} onChange={e => change("description", e.target.value)} /></label>
      <div className="sp-form-grid">{[["unitPrice", "Unit Price (ETB)", "0.01"], ["stockQuantity", "Stock Quantity", "1"]].map(([key, label, step]) => <label className="sp-field" key={key}>
        <span>{label}</span><input type="number" min={key === "unitPrice" ? "0.01" : "0"} step={step} value={values[key]} onChange={e => change(key, e.target.value)} aria-invalid={!!errors[key]} />{errors[key] && <small className="sp-error">{errors[key]}</small>}
      </label>)}</div>
      <label className="sp-check"><input type="checkbox" checked={values.isActive} onChange={e => change("isActive", e.target.checked)} />Active Status</label>
      {errors.general && <p className="sp-error" role="alert">{errors.general}</p>}
      <div className="sp-form-actions"><button type="button" className="sp-outline" onClick={onClose}>Cancel</button><button type="submit" className="sp-primary" disabled={saving}>{saving ? "Saving..." : product ? "Save Changes" : "Add Product"}</button></div>
    </form>
  </SupplierModal>;
}

function Pagination({ page, totalPages, onPage }) {
  return <nav className="sp-pagination" aria-label="Product pages">
    <button disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ArrowLeft size={17} /></button>
    {Array.from({ length: totalPages }, (_, i) => i + 1).map(number => <button key={number} aria-current={page === number ? "page" : undefined} onClick={() => onPage(number)}>{number}</button>)}
    <button disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Next page"><ArrowRight size={17} /></button>
  </nav>;
}

export default function ProductCatalog() {
  const { demo, profile, products, meta, productState, loadProducts, revision, retryProducts, saveProduct, setNotice } = useSupplierWorkspace();
  const [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState(null);
  const search = params.get("search") || "";
  const status = params.get("status") || "all";
  const filtered = demo ? products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()) && (status === "all" || (status === "active" ? p.isActive : !p.isActive))) : products;
  const total = demo ? filtered.length : meta?.total || 0;
  const totalPages = Math.max(1, demo ? Math.ceil(total / pageSize) : meta?.totalPages || 1);
  const requestedPage = Math.max(1, Number.parseInt(params.get("page"), 10) || 1);
  const page = demo ? Math.min(totalPages, requestedPage) : requestedPage;
  const visible = demo ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered;
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    loadProducts({ page: requestedPage, limit: pageSize, search, ...(status !== "all" ? { status } : {}) }, controller.signal);
    return () => controller.abort();
  }, [demo, loadProducts, requestedPage, search, status, revision]);
  function update(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  }
  async function save(value) {
    await saveProduct(value, editor === "new" ? undefined : value.id);
    if (editor === "new") setParams({});
    setNotice(editor === "new" ? "Product added successfully." : "Product updated successfully.");
    setEditor(null);
  }
  async function toggle(product) {
    try {
      await saveProduct({ ...product, isActive: !product.isActive }, product.id);
      setNotice(product.isActive ? "Product deactivated." : "Product activated.");
    } catch (error) { setNotice(error.response?.data?.message || "Failed to update product. Please try again."); }
  }
  return <div className="sp-page">
    <SupplierHeading title="Product Catalog" description="Manage your products and inventory." icon={Box} action={<button className="sp-primary" onClick={() => setEditor("new")}><Plus size={20} />Add Product</button>} />
    <div className="sp-content sp-catalog-content">
      <div className="sp-catalog-toolbar">
        <label className="sp-catalog-search"><Search size={19} /><input value={search} onChange={e => update("search", e.target.value)} placeholder="Search by product name..." aria-label="Search by product name" /></label>
        <select aria-label="Filter by status" value={status} onChange={e => update("status", e.target.value === "all" ? "" : e.target.value)}><option value="all">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <div className="sp-page-count">Showing {total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} of {total} products</div>
        <Pagination page={page} totalPages={totalPages} onPage={n => update("page", String(n))} />
      </div>
      {!demo && productState === "loading" ? <div className="sp-panel sp-skeleton" role="status">Loading products...</div> : !demo && productState === "error" ? <div className="sp-panel sp-empty" role="alert">Failed to load products. Please try again. <button className="sp-outline" onClick={retryProducts}>Retry</button></div> : visible.length ? <div className="sp-product-grid">{visible.map(product => <article className="sp-product-card" key={product.id}>
        <div className="sp-product-top"><ProductArtwork kind={product.image} /><span className={`sp-status ${product.isActive ? "" : "inactive"}`}>● {product.isActive ? "Active" : "Inactive"}</span></div>
        <h2>{product.name}</h2><p className="sp-supplier-name">{profile?.companyName || "Supplier"}</p>
        <div className="sp-product-meta"><span><Tag size={18} fill="currentColor" /> <strong>{priceFormat.format(product.unitPrice)} ETB</strong></span><span><Package size={18} /> Stock: {product.stockQuantity}</span></div>
        <div className="sp-product-actions"><button className="sp-outline" onClick={() => setEditor(product)}><Pencil size={16} />Edit</button><button className={product.isActive ? "sp-danger" : "sp-primary"} onClick={() => toggle(product)}>{product.isActive ? <Ban size={17} /> : <Check size={17} />}{product.isActive ? "Deactivate" : "Activate"}</button></div>
      </article>)}</div> : <div className="sp-empty"><Package size={34} /><h2>{search || status !== "all" ? "No matching products" : "No products added yet."}</h2><p>{search || status !== "all" ? "Try a different search or status filter." : "Click Add Product to add your first item to the catalog."}</p>{!search && status === "all" && <button className="sp-primary" onClick={() => setEditor("new")}><Plus size={18} />Add Product</button>}</div>}
      {total > 0 && <div className="sp-bottom-pages"><Pagination page={page} totalPages={totalPages} onPage={n => update("page", String(n))} /></div>}
    </div>
    {editor && <ProductEditor product={editor === "new" ? null : editor} onClose={() => setEditor(null)} onSave={save} />}
  </div>;
}
