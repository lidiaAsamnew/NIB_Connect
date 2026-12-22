import api from "./api";

export async function getSupplierDashboard(params, signal) {
  const { data } = await api.get("/supplier/dashboard", { params, signal });
  if (!data?.data?.inventory || !Array.isArray(data.data.inventoryAlerts)) throw new Error("Unexpected dashboard response.");
  return data.data;
}
