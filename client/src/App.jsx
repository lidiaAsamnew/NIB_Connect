import { BrowserRouter, Routes, Route } from "react-router-dom";
import EscrowTester from "./pages/internal/EscrowTester";
import OrderLifecycle from "./pages/internal/OrderLifecycle";
import ClearingMonitor from "./pages/internal/ClearingMonitor";
import Reconciliation from "./pages/internal/Reconciliation";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<h1 className="p-4 text-2xl font-bold">NIB-Connect</h1>} />
        <Route path="/internal/escrow-tester" element={<EscrowTester />} />
        <Route path="/internal/order-lifecycle" element={<OrderLifecycle />} />
        <Route path="/internal/clearing-monitor" element={<ClearingMonitor />} />
        <Route path="/internal/reconciliation" element={<Reconciliation />} />
      </Routes>
    </BrowserRouter>
  );
}