import api from "./api";

const orderPath = id => `/supplier/orders/${encodeURIComponent(id)}`;
export async function listSupplierOrders(params, signal) {
  const { data } = await api.get("/supplier/orders", { params, signal });
  if (!Array.isArray(data?.data) || !data?.meta) throw new Error("Unexpected order list response.");
  return data;
}
export async function getSupplierOrder(id, signal) {
  const { data } = await api.get(orderPath(id), { signal });
  return data.data;
}
export async function getSupplierWaybill(id, signal) {
  const { data } = await api.get(`${orderPath(id)}/waybill`, { signal });
  return data.data;
}
export async function dispatchSupplierOrder(id) {
  const { data } = await api.post(`${orderPath(id)}/dispatch`);
  return data;
}
export async function markSupplierOrderArrived(id) {
  const { data } = await api.post(`${orderPath(id)}/mark-arrived`);
  return data;
}
