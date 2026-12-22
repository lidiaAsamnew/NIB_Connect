import { Navigate, Route } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute";
import SupplierLayout from "../layouts/SupplierLayout";
import { SupplierPlaceholder } from "../pages/supplier/SupplierPages";
import SupplierDashboard from "../pages/supplier/SupplierDashboard";
import SupplierProfile from "../pages/supplier/SupplierProfile";
import ProductCatalog from "../pages/supplier/ProductCatalog";
import { SupplierOrders, SupplierOrderDetail, SupplierWaybill } from "../pages/supplier/SupplierOrders";
import { SupplierSettlements, SettlementReceipt } from "../pages/supplier/SupplierSettlements";

export default function supplierRoutes() {
  return <Route element={<ProtectedRoute allowedRoles={["TIER1_SUPPLIER"]} deniedMessage="Access denied. This area is only for Tier-1 suppliers."><SupplierLayout /></ProtectedRoute>}>
    <Route path="/supplier" element={<Navigate to="/supplier/dashboard" replace />} />
    <Route path="/supplier/dashboard" element={<SupplierDashboard />} />
    <Route path="/supplier/profile" element={<SupplierProfile />} />
    <Route path="/supplier/products" element={<ProductCatalog />} />
    <Route path="/supplier/orders" element={<SupplierOrders />} />
    <Route path="/supplier/orders/:id" element={<SupplierOrderDetail />} />
    <Route path="/supplier/waybills/:orderId" element={<SupplierWaybill />} />
    <Route path="/supplier/settlements" element={<SupplierSettlements />} />
    <Route path="/supplier/settlements/:orderId" element={<SettlementReceipt />} />
    <Route path="/supplier/notifications" element={<SupplierPlaceholder />} />
    <Route path="/supplier/waybills" element={<SupplierPlaceholder />} />
  </Route>;
}
