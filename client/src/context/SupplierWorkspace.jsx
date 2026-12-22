import { useCallback, useEffect, useState } from "react";
import { SupplierWorkspace } from "./useSupplierWorkspace";
import { getSupplierProfile, getSupplierProducts, saveSupplierProfile, saveSupplierProduct } from "../services/supplierService";

const examples = [
  ["Cement Bag 50kg", 850, 120, "cement"], ["Steel Rod 12mm", 1250, 200, "steel"],
  ["Emulsion Paint 5L", 950, 80, "paint"], ["PVC Pipe 2 inch", 650, 150, "pipe"],
  ["Roofing Sheet", 1800, 0, "roof"], ["Cement Bag 40kg", 780, 90, "cement"],
  ["Steel Rod 10mm", 1020, 110, "steel"], ["Primer Paint 5L", 720, 60, "paint"],
  ["PVC Pipe 1 inch", 410, 125, "pipe"], ["Roofing Sheet 3m", 1550, 45, "roof"],
  ["Cement Bag 25kg", 480, 70, "cement"], ["Steel Rod 8mm", 840, 95, "steel"],
  ["Exterior Paint 10L", 1650, 30, "paint"], ["PVC Pipe 3 inch", 920, 80, "pipe"],
  ["Roofing Sheet 2m", 1100, 55, "roof"], ["Cement Bag 30kg", 590, 85, "cement"],
  ["Steel Rod 16mm", 1740, 100, "steel"], ["Interior Paint 5L", 830, 42, "paint"],
  ["PVC Pipe 4 inch", 1200, 65, "pipe"], ["Roofing Sheet 4m", 2200, 20, "roof"],
  ["Cement Bag 20kg", 390, 50, "cement"], ["Steel Rod 20mm", 2150, 35, "steel"],
  ["Weatherproof Paint 5L", 1200, 25, "paint"], ["PVC Pipe 6 inch", 1800, 15, "pipe"],
];
const initialProducts = examples.map(([name, unitPrice, stockQuantity, image], index) => ({
  id: `sample-${index}`, name, unitPrice, stockQuantity, image, isActive: index !== 4,
  description: `${name} construction material.`,
}));

function DemoWorkspace({ children }) {
  const [profile, setProfile] = useState({ companyName: "Melat Construction Materials", tinNumber: "1001234567", discountRate: "5.00", bankAccountNumber: "CBET0012345678", contactPerson: "Melat Mehari", address: "Addis Ababa, Ethiopia", isVerified: false });
  const [products, setProducts] = useState(initialProducts);
  const [notice, setNotice] = useState("");
  async function saveProfile(value) { setProfile(value); }
  async function saveProduct(value, id) {
    if (id) setProducts(current => current.map(p => p.id === id ? value : p));
    else setProducts(current => [{ ...value, id: crypto.randomUUID() }, ...current]);
  }
  return <SupplierWorkspace.Provider value={{ demo: true, profile, profileState: "ready", products, saveProfile, saveProduct, notice, setNotice }}>{children}</SupplierWorkspace.Provider>;
}

function LiveWorkspace({ children }) {
  const [profile, setProfile] = useState(null);
  const [profileState, setProfileState] = useState("loading");
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ total: 0, totalPages: 0 });
  const [productState, setProductState] = useState("loading");
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    getSupplierProfile({ signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) { setProfile(value); setProfileState("ready"); }
    }).catch(() => { if (!controller.signal.aborted) setProfileState("error"); });
    return () => controller.abort();
  }, [profileAttempt]);
  const retryProfile = () => { setProfileState("loading"); setProfileAttempt(n => n + 1); };
  async function saveProfile(value) {
    const saved = await saveSupplierProfile(value, !!profile);
    setProfile(saved);
  }
  const loadProducts = useCallback(async (params, signal) => {
    setProductState("loading");
    try {
      const result = await getSupplierProducts(params, { signal });
      if (!signal.aborted) { setProducts(result.data); setMeta(result.meta); setProductState("ready"); }
    } catch { if (!signal.aborted) setProductState("error"); }
  }, []);
  async function saveProduct(value, id) {
    await saveSupplierProduct(value, id);
    setRevision(n => n + 1);
  }
  return <SupplierWorkspace.Provider value={{ demo: false, profile, profileState, retryProfile, saveProfile, products, meta, productState, loadProducts, revision, retryProducts: () => setRevision(n => n + 1), saveProduct, notice, setNotice }}>{children}</SupplierWorkspace.Provider>;
}

export function SupplierWorkspaceProvider({ children, demo = false }) {
  return demo ? <DemoWorkspace>{children}</DemoWorkspace> : <LiveWorkspace>{children}</LiveWorkspace>;
}
