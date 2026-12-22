import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Toast from "../components/beneficiary/Toast";
import { createOrderingService } from "../services/orderingService.js";
import { isCatalogProduct, OrderingError, parseQuantity } from "../utils/ordering.js";
import "../styles/week2.css";
import "../styles/ordering.css";

const Context = createContext(null);

function OwnerOrderingProvider({ ownerId }) {
  const key = `nib_order_draft_v1:${encodeURIComponent(ownerId)}`;
  const [items, setItems] = useState(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      return Array.isArray(value) ? value.filter((item) => typeof item.productId === "string" && (typeof item.quantity === "number" || typeof item.quantity === "string")) : [];
    } catch { return []; }
  });
  const [notice, setNotice] = useState(null);
  const service = useMemo(() => createOrderingService(ownerId, { demo: import.meta.env.DEV }), [ownerId]);
  const saveItems = useCallback((next) => {
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* The draft remains available during this visit. */ }
    setItems(next);
  }, [key]);
  const addProduct = useCallback((product, value) => {
    const quantity = parseQuantity(value);
    const existing = items.find((item) => item.productId === product.id);
    const total = (existing ? parseQuantity(existing.quantity) ?? 0 : 0) + (quantity ?? 0);
    if (!isCatalogProduct(product)) throw new OrderingError("This product is not available from a verified supplier.");
    if (!quantity) throw new OrderingError("Enter a whole-number quantity of at least 1.");
    if (total > product.stock) throw new OrderingError(`Only ${product.stock} units are available, including items already in your order.`);
    saveItems(existing ? items.map((item) => item.productId === product.id ? { ...item, quantity: String(total) } : item) : [...items, { productId: product.id, quantity: String(quantity) }]);
  }, [items, saveItems]);
  const setQuantity = useCallback((productId, quantity) => saveItems(items.map((item) => item.productId === productId ? { ...item, quantity } : item)), [items, saveItems]);
  const removeProduct = useCallback((productId) => saveItems(items.filter((item) => item.productId !== productId)), [items, saveItems]);
  const clearOrder = useCallback(() => saveItems([]), [saveItems]);
  const notify = useCallback((message, type = "success") => setNotice({ message, type }), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const value = useMemo(() => ({ service, items, addProduct, setQuantity, removeProduct, clearOrder, notify, isDemo: import.meta.env.DEV }), [service, items, addProduct, setQuantity, removeProduct, clearOrder, notify]);
  return <Context.Provider value={value}><Toast notice={notice} onClose={dismissNotice} /><Outlet /></Context.Provider>;
}

export default function OrderingProvider() {
  const { user } = useAuth();
  return <OwnerOrderingProvider key={user.id} ownerId={user.id} />;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useOrdering() {
  const context = useContext(Context);
  if (!context) throw new Error("Ordering pages must use the protected beneficiary route.");
  return context;
}
