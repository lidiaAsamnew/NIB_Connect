import { Navigate, Route, Routes } from "react-router-dom";
import PublicLayout from "./layouts/PublicLayout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";
import NotFound from "./pages/NotFound";
import Offline from "./pages/Offline";
import beneficiaryRoutes from "./routes/beneficiaryRoutes";
import supplierRoutes from "./routes/supplierRoutes";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/offline" element={<Offline />} />
      <Route element={<PublicLayout />}>
        <Route path="/not-found" element={<NotFound />} />
      </Route>
      {beneficiaryRoutes()}
      {supplierRoutes()}
      <Route path="*" element={<Navigate to="/not-found" replace />} />
    </Routes>
  );
}
