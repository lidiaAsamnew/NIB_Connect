// Student 3 Week 5: cancellation, operator recovery, reconciliation and EU report API calls.
//
// Uses the shared `api` instance (JWT attached automatically once Student 4's login is merged).
// `config` is optional; internal test pages pass the dev x-user-id header.
import api from "./api";

const enc = encodeURIComponent;

export const reconciliationService = {
  // POST /api/orders/:id/cancel { reason } (owner startup, order's supplier, operator; PLACED only)
  async cancelOrder(orderId, reason, config) {
    const response = await api.post(`/orders/${enc(orderId)}/cancel`, { reason }, config);
    return response.data; // { success, message, data: { status, voucherStatus, restoredStock, ... } }
  },

  // POST /api/ops/orders/:id/retry-clearing (operator): issues a new delivery OTP
  async retryClearing(orderId, config) {
    const response = await api.post(`/ops/orders/${enc(orderId)}/retry-clearing`, null, config);
    return response.data;
  },

  // GET /api/ops/reconciliation (operator / EU)
  async getReconciliation(config) {
    const response = await api.get("/ops/reconciliation", config);
    return response.data.data;
  },
};

// EU MEAL reports (operator / EU). params: { startDate, endDate, excludeCancelled }
export const euReportsService = {
  async weeklyAllocationStream(params, config) {
    return (await api.get("/reports/weekly-allocation-stream", { ...config, params })).data.data;
  },
  async sectorSummary(params, config) {
    return (await api.get("/reports/sector-summary", { ...config, params })).data.data;
  },
  async regionSummary(params, config) {
    return (await api.get("/reports/region-summary", { ...config, params })).data.data;
  },
  async orderStatusSummary(params, config) {
    return (await api.get("/reports/order-status-summary", { ...config, params })).data.data;
  },
};
