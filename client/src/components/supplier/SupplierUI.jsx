import { useEffect, useRef } from "react";
import { ChevronRight, Home, X } from "lucide-react";
import { Link } from "react-router-dom";

export function Botanical({ className = "" }) {
  return <svg className={className} viewBox="0 0 150 150" aria-hidden="true" fill="currentColor">
    <path d="M89 150c-3-42-14-71-39-100 25 22 40 55 45 100zM91 121c10-33 26-53 46-69-13 24-26 49-42 75z" />
    <path d="M66 82C37 80 20 61 9 28c31 5 53 21 57 54zM76 68C60 46 62 22 78 1c13 24 17 46-2 67zM97 95c-2-30 13-51 43-68-4 32-15 56-43 68zM83 125c-25 1-45-12-59-36 27 1 48 11 59 36zM106 130c9-24 25-39 44-44-4 25-17 42-44 44z" />
  </svg>;
}

export function LeafLogo() {
  return <svg className="sp-leaf-logo" viewBox="0 0 54 54" aria-hidden="true" fill="currentColor">
    <path d="M9 51c11-9 18-19 25-35l3 1C29 35 20 46 12 53zM24 29C10 31 5 21 5 8c13 2 22 8 19 21zM30 21C24 9 33 3 47 2c-1 13-7 21-17 19zM26 37c2-14 12-19 26-20-2 15-10 23-26 20zM17 44C5 43 1 35 2 24c12 2 18 8 15 20z" />
  </svg>;
}

export function SupplierHeading({ title, description, icon: Icon, action }) {
  return <div className="sp-heading">
    <Botanical className="sp-heading-leaves" />
    <div className="sp-breadcrumb"><Link to="/supplier/dashboard" aria-label="Supplier dashboard"><Home size={17} fill="currentColor" /></Link><ChevronRight size={15} /><span>{title === "Product Catalog" ? "Products" : title}</span></div>
    <div className="sp-heading-row"><span className="sp-heading-icon"><Icon size={37} /></span><div><h1>{title}</h1><p>{description}</p></div>{action && <div className="sp-heading-action">{action}</div>}</div>
  </div>;
}

export function SupplierModal({ title, children, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  return <dialog ref={dialog} className="sp-dialog" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="sp-dialog-head"><h2>{title}</h2><button type="button" className="sp-icon-button" onClick={onClose} aria-label="Close form"><X size={20} /></button></div>
    {children}
  </dialog>;
}
