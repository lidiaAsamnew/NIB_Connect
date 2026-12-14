import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Bell, Box, Building2, FileText, LayoutDashboard, LogOut, Menu, Package, Search, Wallet } from "lucide-react";
import Logo from "../components/Logo";
import { useAuth } from "../context/AuthContext";

const links = [
  ["Dashboard", "/supplier/dashboard", LayoutDashboard],
  ["Supplier Profile", "/supplier/profile", Building2],
  ["Products", "/supplier/products", Box],
  ["Received Orders", "/supplier/orders", Package],
  ["Digital Waybills", "/supplier/waybills", FileText],
  ["Settlements", "/supplier/settlements", Wallet],
  ["Notifications", "/supplier/notifications", Bell],
];

export default function SupplierLayout() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const name = user?.fullName || "Supplier";
  const item = "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition";
  const signOut = () => { logout(); navigate("/login", { replace: true }); };

  return <div className="supplier-app">
    {open && <button aria-label="Close navigation" className="supplier-scrim" onClick={() => setOpen(false)} />}
    <aside className={`supplier-sidebar ${open ? "is-open" : ""}`}>
      <Logo light subtitleText="Supplier Portal" />
      <nav aria-label="Supplier navigation" className="mt-8 flex-1 space-y-1">
        {links.map(([label, to, Icon]) => <NavLink key={to} to={to} end={to === "/supplier/dashboard"} className={({ isActive }) => `${item} ${isActive ? "supplier-nav-active" : "hover:bg-white/10"}`} onClick={() => setOpen(false)}><Icon size={19} />{label}{label === "Notifications" && <span className="ml-auto rounded-full bg-rose-500 px-2 text-xs">3</span>}</NavLink>)}
        <button className={`${item} w-full hover:bg-white/10`} onClick={signOut}><LogOut size={19} />Logout</button>
      </nav>
      <div className="supplier-help"><strong>Need Help?</strong><p>Contact NIB Support for assistance.</p><a href="mailto:support@nib-connect.example">Support</a></div>
    </aside>
    <section className="supplier-workspace">
      <header className="supplier-topbar">
        <button className="supplier-menu" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(!open)}><Menu /></button>
        <label className="supplier-search"><Search size={18} /><input aria-label="Search orders and products" placeholder="Search orders, products…" /></label>
        <div className="supplier-account"><button className="supplier-notice" aria-label="Notifications"><Bell size={20} /><span>3</span></button><i /><span className="supplier-avatar">{name.slice(0, 2).toUpperCase()}</span><div className="supplier-account-name"><strong>{name}</strong><small>Tier-1 Supplier</small></div></div>
      </header>
      <main className="supplier-main"><Outlet /></main>
      <footer className="supplier-footer">NIB-Connect <span>·</span> Supplier Enterprise Suite</footer>
    </section>
  </div>;
}
