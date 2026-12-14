import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Box, Building2, Check, FileText, Leaf, Package, ShoppingCart, Wallet } from "lucide-react";

const sections = {
  "/supplier/profile": ["Supplier Profile", "Manage your business details and verification information.", Building2],
  "/supplier/products": ["Products", "Your product catalogue will appear here.", Box],
  "/supplier/orders": ["Received Orders", "Orders assigned to your supplier account will appear here.", ShoppingCart],
  "/supplier/settlements": ["Settlements", "Track cleared orders and settlement activity here.", Wallet],
  "/supplier/notifications": ["Notifications", "Supplier updates and alerts will appear here.", Check],
};

export function SupplierDashboard() {
  return <>
    <section className="supplier-welcome"><div className="supplier-welcome-icon"><Building2 size={34} /></div><div><p className="supplier-eyebrow">SUPPLIER ENTERPRISE SUITE</p><h1>Welcome to NIB-Connect</h1><p>Manage your products, fulfil orders and access settlement information.</p></div><Leaf className="supplier-leaf" size={118} /></section>
    <div className="supplier-stats">
      {[[Box, "Total Products", "—", "Catalogue overview"], [ShoppingCart, "Pending Orders", "—", "Orders awaiting action"], [Wallet, "Settled Amount", "—", "Settlement summary"], [Check, "Verified Waybills", "—", "Delivery records"]].map(([Icon, title, value, note]) => <article className="supplier-stat" key={title}><span><Icon size={23} /></span><div><small>{title}</small><strong>{value}</strong><em>{note}</em></div></article>)}
    </div>
    <div className="supplier-dashboard-grid">
      <section className="supplier-card supplier-overview"><h2><span><FileText size={20} /></span>Performance Overview</h2><div className="supplier-empty-chart"><div className="supplier-bars">{[28,48,39,58,46,68,55,82,70,92,76,64].map((height, i) => <i key={i} style={{ height: `${height}%` }} />)}</div><div className="supplier-chart-labels"><span>Week 1</span><span>Week 2</span><span>Week 3</span><span>Week 4</span></div></div><p className="supplier-muted">Performance data will appear as supplier activity is recorded.</p></section>
      <section className="supplier-card supplier-recent"><div className="supplier-card-heading"><h2><span><ShoppingCart size={20} /></span>Recent Orders</h2><Link to="/supplier/orders">View all <ArrowRight size={16} /></Link></div><div className="supplier-empty"><Package size={27} /><p>No orders to display yet</p><small>Received orders will appear here.</small></div></section>
      <section className="supplier-card supplier-actions"><h2><span><ArrowUpRight size={20} /></span>Quick Actions</h2><div className="supplier-action-grid"><Link to="/supplier/products"><Box />Manage Products <ArrowRight size={15} /></Link><Link to="/supplier/orders"><ShoppingCart />View Orders <ArrowRight size={15} /></Link><Link to="/supplier/settlements"><Wallet />View Settlements <ArrowRight size={15} /></Link></div></section>
      <section className="supplier-card supplier-info"><div className="supplier-card-heading"><h2><span><Building2 size={20} /></span>Supplier Information</h2><span className="supplier-verified"><Check size={15} /> Account role</span></div><div className="supplier-info-body"><div className="supplier-store-art"><Building2 size={39} /></div><div><strong>Supplier account</strong><p>Tier-1 Supplier</p><small>Business details can be completed in your profile.</small></div><Link to="/supplier/profile" aria-label="Edit supplier profile"><ArrowRight /></Link></div></section>
    </div>
  </>;
}

export function SupplierPlaceholder() {
  const location = useLocation();
  const params = useParams();
  const [title, description, Icon] = sections[location.pathname] || (location.pathname.includes("waybills") ? ["Digital Waybills", `Waybill details for order ${params.orderId || ""} will appear here.`, FileText] : location.pathname.includes("/orders/") ? ["Order Details", `Details for order ${params.id || ""} will appear here.`, ShoppingCart] : ["Supplier Dashboard", "Supplier overview.", Building2]);
  return <section className="supplier-page"><div className="supplier-page-icon"><Icon size={25} /></div><p className="supplier-eyebrow">SUPPLIER PORTAL</p><h1>{title}</h1><p>{description}</p><div className="supplier-coming"><span><Check size={17} /></span><div><strong>Supplier workspace ready</strong><small>This page is set up for the next implementation phase.</small></div></div><Link className="supplier-back-link" to="/supplier/dashboard">Return to dashboard <ArrowRight size={16} /></Link></section>;
}
