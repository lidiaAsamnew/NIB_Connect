// Student 3: delivery handshake, clearing receipt and escrow transaction API calls.
//
// Uses the shared `api` instance, so the JWT is attached automatically once Student 4's
// login is merged. `config` is optional (internal test pages pass the dev x-user-id header).
import api from "./api";

const enc = encodeURIComponent;

export const clearingService = {
  // POST /api/orders/:id/confirm-delivery  { otp } (beneficiary)
  // -> { orderId, status, voucherStatus, clearingReference, settledAmount, clearedAt }
  async confirmDelivery(orderId, otp, config) {
    const response = await api.post(`/orders/${enc(orderId)}/confirm-delivery`, { otp }, config);
    return response.data; // { success, message, data }
  },

  // GET /api/orders/:id/clearing-receipt (bank account comes masked, e.g. ****6789)
  async getClearingReceipt(orderId, config) {
    const response = await api.get(`/orders/${enc(orderId)}/clearing-receipt`, config);
    return response.data.data;
  },

  // GET /api/escrow/transactions?direction=&orderId=&page=&limit=
  // Operator/EU: all. Supplier: own CREDITs. Startup: own DEBITs.
  async listEscrowTransactions(params = {}, config) {
    const response = await api.get("/escrow/transactions", { ...config, params });
    return response.data; // { success, data: [...], pagination }
  },

  // GET /api/escrow/transactions/:orderId
  async getOrderEscrowTransactions(orderId, config) {
    const response = await api.get(`/escrow/transactions/${enc(orderId)}`, config);
    return response.data.data;
  },

  // GET /api/escrow/clearing-overview (operator / EU) -> { awaitingHandshake[], recentlyCleared[] }
  async getClearingOverview(config) {
    const response = await api.get("/escrow/clearing-overview", config);
    return response.data.data;
  },
};
