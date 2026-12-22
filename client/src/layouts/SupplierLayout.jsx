import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Bell, Box, ChevronDown, FileText, Headphones, Home, LogOut, Menu, Search, ShoppingCart, UserRound, Wallet } from "lucide-react";
import { Botanical, LeafLogo } from "../components/supplier/SupplierUI";
import { SupplierWorkspaceProvider } from "../context/SupplierWorkspace";
import { useSupplierWorkspace } from "../context/useSupplierWorkspace";
import { useAuth } from "../context/AuthContext";

const links = [
  ["Dashboard", "/supplier/dashboard", Home], ["Supplier Profile", "/supplier/profile", UserRound],
  ["Products", "/supplier/products", Box], ["Supplier Orders", "/supplier/orders", ShoppingCart],
  ["Digital Waybills", "/supplier/waybills", FileText], ["Settlements", "/supplier/settlements", Wallet],
  ["Notifications", "/supplier/notifications", Bell],
];

export function SupplierShell({ onLogout }) {
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { profile, notice, setNotice } = useSupplierWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const name = profile?.contactPerson || "Supplier";
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);
  function signOut() { onLogout(); navigate("/login", { replace: true }); }
  function searchProducts(event) {
    event.preventDefault();
    const destination = location.pathname.startsWith("/supplier/dashboard") ? "/supplier/dashboard" : location.pathname.startsWith("/supplier/settlements") ? "/supplier/settlements" : location.pathname.startsWith("/supplier/orders") ? "/supplier/orders" : "/supplier/products";
    navigate(`${destination}${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`);
    setSearch("");
  }
  const featurePage = ["/supplier/profile", "/supplier/products", "/supplier/dashboard"].includes(location.pathname) || location.pathname.startsWith("/supplier/orders") || location.pathname.startsWith("/supplier/waybills/") || location.pathname.startsWith("/supplier/settlements");
  return <div className="supplier-app">
    {open && <button aria-label="Close navigation" className="supplier-scrim" onClick={() => setOpen(false)} />}
    <aside className={`supplier-sidebar ${open ? "is-open" : ""}`}>
      <div className="sp-brand"><LeafLogo /><div><strong>NIB-Connect</strong><span>Supplier Portal</span></div></div>
      <nav aria-label="Supplier navigation" className="sp-nav">
        {links.map(([label, to, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => isActive ? "active" : ""} onClick={() => setOpen(false)}><Icon size={24} />{label}{label === "Notifications" && <span className="sp-nav-count">2</span>}</NavLink>)}
        <button onClick={signOut}><LogOut size={24} />Logout</button>
      </nav>
      <div className="sp-sidebar-help"><strong>Need Help?</strong><p>Contact support for assistance.</p><a href="mailto:support@nib-connect.example"><Headphones size={17} />Support</a></div>
      <Botanical className="sp-sidebar-leaves" />
    </aside>
    <section className="supplier-workspace">
      <header className="supplier-topbar">
        <button className="supplier-menu" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(!open)}><Menu /></button>
        <form className="supplier-search" onSubmit={searchProducts}><Search size={20} /><input aria-label={location.pathname.startsWith("/supplier/dashboard") ? "Search dashboard orders" : location.pathname.startsWith("/supplier/orders") ? "Search orders" : "Search products"} placeholder={location.pathname.startsWith("/supplier/dashboard") ? "Search by order ID, waybill code or startup..." : location.pathname.startsWith("/supplier/orders") ? "Search orders..." : "Search in NIB-Connect..."} value={search} onChange={e => setSearch(e.target.value)} /></form>
        <div className="supplier-account"><button className="supplier-notice" aria-label="Notifications" onClick={() => navigate("/supplier/notifications")}><Bell size={22} /><span>2</span></button><i />
          <div className="sp-account-wrap"><button className="sp-account-button" aria-expanded={accountOpen} onClick={() => setAccountOpen(!accountOpen)}><span className="supplier-avatar">{name.split(" ").map(part => part[0]).slice(0, 2).join("").toUpperCase()}</span><span className="supplier-account-name"><strong>{name}</strong><small>Tier-1 Supplier</small></span><ChevronDown size={17} /></button>
            {accountOpen && <div className="sp-account-menu"><button onClick={() => { navigate("/supplier/profile"); setAccountOpen(false); }}>Supplier Profile</button><button onClick={signOut}>Logout</button></div>}
          </div>
        </div>
      </header>
      <main className={featurePage ? "sp-main" : "supplier-main"}><Outlet />{featurePage && <div className="sp-bottom-botanical" aria-hidden="true"><Botanical /><Botanical /></div>}</main>
      {!featurePage && <footer className="supplier-footer">NIB-Connect <span>·</span> Supplier Enterprise Suite</footer>}
      {notice && <div className="sp-toast" role="status">{notice}</div>}
    </section>
  </div>;
}

export default function SupplierLayout() {
  const { logout } = useAuth();
  return <SupplierWorkspaceProvider><SupplierShell onLogout={logout} /></SupplierWorkspaceProvider>;
}
