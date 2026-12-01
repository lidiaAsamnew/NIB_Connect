import { createOrderingDemoProvider } from "./orderingDemoService.js";
import { OrderingError } from "../utils/ordering.js";

/**
 * Provider boundary for frontend view models, not a backend wire contract.
 * After merge, supply a provider that maps confirmed API responses and errors
 * through the existing authenticated Axios client. No HTTP routes are guessed.
 */
export function createOrderingService(ownerId, { demo = false, provider } = {}) {
  if (provider) return provider;
  if (demo) return createOrderingDemoProvider(ownerId);
  const unavailable = async () => { throw new OrderingError("The ordering service is not connected yet. Please try again after it is available."); };
  return { getProducts: unavailable, getProduct: unavailable, getPlacementData: unavailable, getOrders: unavailable, getOrder: unavailable, placeOrder: unavailable };
}
