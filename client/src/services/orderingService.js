import { createOrderingDemoProvider } from "./orderingDemoService.js";
import { OrderingError } from "../utils/ordering.js";
import api from "./api.js";

export async function confirmOrderDelivery(orderId, otp, { signal } = {}) {
  try {
    const { data } = await api.post(`/orders/${encodeURIComponent(orderId)}/confirm-delivery`, { otp }, { signal });
    if (!data || typeof data !== "object" || data.success !== true || !data.data || typeof data.data !== "object") {
      throw new OrderingError("The server could not confirm delivery. Please try again.");
    }
    return data.data;
  } catch (error) {
    if (error instanceof OrderingError) throw error;
    const status = error?.response?.status;
    const code = error?.response?.data?.code;
    if (status === 401 || status === 403) throw error;
    if (status === 409) throw new OrderingError("This order has already been verified and cleared.");
    if (status === 410 || code === "OTP_EXPIRED") throw new OrderingError("OTP_EXPIRED");
    if (code === "INVALID_OTP" || status === 400) throw new OrderingError("INVALID_OTP");
    if (status === 422) throw new OrderingError("Delivery confirmation is not available yet.");
    throw new OrderingError("We could not confirm delivery. Please check your connection and try again.");
  }
}

/**
 * Provider boundary for frontend view models, not a backend wire contract.
 * After merge, supply a provider that maps confirmed API responses and errors
 * through the existing authenticated Axios client.
 */
export function createOrderingService(ownerId, { demo = false, provider } = {}) {
  if (provider) return provider;
  if (demo) return createOrderingDemoProvider(ownerId);
  const unavailable = async () => { throw new OrderingError("The ordering service is not connected yet. Please try again after it is available."); };
  return { getProducts: unavailable, getProduct: unavailable, getPlacementData: unavailable, getOrders: unavailable, getOrder: unavailable, placeOrder: unavailable, confirmDelivery: (id, otp, options) => confirmOrderDelivery(id, otp, options) };
}
