import { createOrderingDemoProvider } from "./orderingDemoService.js";
import { OrderingError } from "../utils/ordering.js";
import api from "./api.js";

function ordersFrom(body) {
  const orders = Array.isArray(body) ? body : body?.success === true && Array.isArray(body.data) ? body.data : null;
  if (!orders) throw new OrderingError("The server returned an unexpected order list. Please try again.");
  return orders;
}

async function getOrders({ signal } = {}) {
  const { data } = await api.get("/orders", { signal });
  return ordersFrom(data);
}

async function confirmDelivery(id, otp, { signal } = {}) {
  try {
    const { data } = await api.post(`/orders/${encodeURIComponent(id)}/confirm-delivery`, { otp }, { signal });
    if (!data || typeof data !== "object") throw new OrderingError("The server could not confirm delivery. Please try again.");
    return data.data && typeof data.data === "object" ? data.data : data;
  } catch (error) {
    if (error instanceof OrderingError) throw error;
    const status = error?.response?.status;
    const code = error?.response?.data?.code;
    if (status === 401 || status === 403) throw error;
    if (status === 409) throw new OrderingError("This order has already been verified and cleared.");
    if (status === 410 || code === "OTP_EXPIRED") throw new OrderingError("OTP_EXPIRED");
    if (status === 400 || code === "INVALID_OTP") throw new OrderingError("INVALID_OTP");
    if (status === 422) throw new OrderingError("Delivery confirmation is not available yet.");
    throw new OrderingError("We could not confirm delivery. Please check your connection and try again.");
  }
}

/**
 * The assigned order-list and OTP-confirmation routes use the authenticated API
 * client. Catalog and placement remain unavailable until their request/response
 * contracts are supplied by the backend team.
 */
export function createOrderingService(ownerId, { demo = false, provider } = {}) {
  if (provider) return provider;
  if (demo) return createOrderingDemoProvider(ownerId);
  const unavailable = async () => { throw new OrderingError("The ordering service is not connected yet. Please try again after it is available."); };
  return { getProducts: unavailable, getProduct: unavailable, getPlacementData: unavailable, getOrders, getOrder: async (id, options) => (await getOrders(options)).find((order) => String(order.id) === String(id)) ?? null, placeOrder: unavailable, confirmDelivery };
}
