import api from "./api";

export async function listSettlements(params, signal) {
  const { data } = await api.get("/supplier/settlements", { params, signal });
  if (!Array.isArray(data?.data) || !data?.meta) throw new Error("Unexpected settlement list response.");
  return data;
}

export async function settlementSummary(signal) {
  const { data } = await api.get("/supplier/settlements/summary", { signal });
  if (!data?.data) throw new Error("Unexpected settlement summary response.");
  return data.data;
}

export async function getSettlement(orderId, signal) {
  const { data } = await api.get(`/supplier/settlements/${encodeURIComponent(orderId)}`, { signal });
  if (!data?.data) throw new Error("Unexpected settlement receipt response.");
  return data.data;
}
