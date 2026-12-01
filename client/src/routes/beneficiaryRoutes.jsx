import { Route } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute";
import BeneficiaryLayout from "../layouts/BeneficiaryLayout";
import BeneficiaryDataProvider from "../context/BeneficiaryDataContext";
import OrderingProvider from "../context/OrderingContext";
import Dashboard from "../pages/beneficiary/Dashboard";
import Placeholder from "../pages/beneficiary/Placeholder";
import StartupProfile from "../pages/beneficiary/StartupProfile";
import Vouchers from "../pages/beneficiary/Vouchers";
import Products from "../pages/beneficiary/Products";
import ProductDetail from "../pages/beneficiary/ProductDetail";
import NewOrder from "../pages/beneficiary/NewOrder";
import MyOrders from "../pages/beneficiary/MyOrders";
import OrderDetail from "../pages/beneficiary/OrderDetail";
import { ROLES } from "../utils/constants";

const PAGES = [
  ["/notifications", "Notifications"],
];

// Call this as a function inside <Routes> so React Router sees the <Route> elements.
export default function beneficiaryRoutes() {
  return (
    <Route
      element={
        <ProtectedRoute allowedRoles={[ROLES.STARTUP_OWNER]}>
          <BeneficiaryLayout />
        </ProtectedRoute>
      }
    >
      <Route path="/dashboard" element={<Dashboard />} />
      <Route element={<BeneficiaryDataProvider />}>
        <Route path="/startup/profile" element={<StartupProfile />} />
        <Route path="/vouchers" element={<Vouchers />} />
      </Route>
      <Route element={<OrderingProvider />}>
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<ProductDetail />} />
        <Route path="/orders/new" element={<NewOrder />} />
        <Route path="/orders" element={<MyOrders />} />
        <Route path="/orders/:id" element={<OrderDetail />} />
      </Route>
      {PAGES.map(([path, title]) => (
        <Route key={path} path={path} element={<Placeholder title={title} />} />
      ))}
    </Route>
  );
}
