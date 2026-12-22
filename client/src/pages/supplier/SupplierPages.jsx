import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowRight, Box, Building2, Check, FileText, ShoppingCart, Wallet } from "lucide-react";

const sections = {
  "/supplier/profile": ["Supplier Profile", "Manage your business details and verification information.", Building2],
  "/supplier/products": ["Products", "Your product catalogue will appear here.", Box],
  "/supplier/orders": ["Received Orders", "Orders assigned to your supplier account will appear here.", ShoppingCart],
  "/supplier/settlements": ["Settlements", "Track cleared orders and settlement activity here.", Wallet],
  "/supplier/notifications": ["Notifications", "Supplier updates and alerts will appear here.", Check],
};

export function SupplierPlaceholder() {
  const location = useLocation();
  const params = useParams();
  const [title, description, Icon] = sections[location.pathname] || (location.pathname.includes("waybills") ? ["Digital Waybills", `Waybill details for order ${params.orderId || ""} will appear here.`, FileText] : location.pathname.includes("/orders/") ? ["Order Details", `Details for order ${params.id || ""} will appear here.`, ShoppingCart] : ["Supplier Dashboard", "Supplier overview.", Building2]);
  return <section className="supplier-page"><div className="supplier-page-icon"><Icon size={25} /></div><p className="supplier-eyebrow">SUPPLIER PORTAL</p><h1>{title}</h1><p>{description}</p><div className="supplier-coming"><span><Check size={17} /></span><div><strong>Supplier workspace ready</strong><small>This page is set up for the next implementation phase.</small></div></div><Link className="supplier-back-link" to="/supplier/dashboard">Return to dashboard <ArrowRight size={16} /></Link></section>;
}
