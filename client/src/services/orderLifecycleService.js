// Student 3: order lifecycle + supplier workflow API calls.
//
// Uses the shared `api` axios instance, so when Student 4's login is merged the
// JWT is attached automatically by her interceptor: real pages call these
// functions with NO extra arguments.
//
// `config` is optional and only needed by internal test pages, e.g. to send the
// temporary dev login header: { headers: { "x-user-id": "<user id>" } }.
import api from "./api";

export const orderLifecycleService = {
  // GET /api/orders/:id/lifecycle
  // -> { orderId, currentStatus, waybillCode, otpExpiresAt, timeline[], handshakeAttempts[] }
  async getLifecycle(orderId, config) {
    const response = await api.get(`/orders/${encodeURIComponent(orderId)}/lifecycle`, config);
    return response.data.data;
  },

  // POST /api/workflow/orders/:id/dispatch (supplier) -> order summary with waybillCode
  async dispatch(orderId, config) {
    const response = await api.post(`/workflow/orders/${encodeURIComponent(orderId)}/dispatch`, null, config);
    return response.data;
  },

  // POST /api/workflow/orders/:id/mark-arrived (supplier) -> order summary with otpExpiresAt
  async markArrived(orderId, config) {
    const response = await api.post(`/workflow/orders/${encodeURIComponent(orderId)}/mark-arrived`, null, config);
    return response.data;
  },

  // DEV ONLY: GET /api/dev/orders/:id/mock-otp (operator). 404 in production.
  async getDevMockOtp(orderId, config) {
    const response = await api.get(`/dev/orders/${encodeURIComponent(orderId)}/mock-otp`, config);
    return response.data.data;
  },
};

// Turns an axios error into one readable message for the UI.
export function getApiErrorMessage(error) {
  if (!error?.response) return "Could not reach the server. Is the backend running?";
  return error.response.data?.message || error.message || "Request failed.";
}
