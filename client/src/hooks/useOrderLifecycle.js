import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage, orderLifecycleService } from "../services/orderLifecycleService";

/**
 * Loads an order's lifecycle (timeline) from GET /api/orders/:id/lifecycle.
 *
 *   const { lifecycle, loading, error, reload } = useOrderLifecycle(orderId);
 *   <OrderTimeline lifecycle={lifecycle} />
 *
 * Pass a falsy orderId to load nothing. `headers` is optional (internal test pages only).
 */
export function useOrderLifecycle(orderId, { headers } = {}) {
  const [lifecycle, setLifecycle] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Compare headers by value so a new object each render does not refetch forever
  const headersKey = JSON.stringify(headers || {});

  const reload = useCallback(async () => {
    if (!orderId) {
      setLifecycle(null);
      setError("");
      return null;
    }
    setLoading(true);
    setError("");
    try {
      const data = await orderLifecycleService.getLifecycle(orderId, {
        headers: JSON.parse(headersKey),
      });
      setLifecycle(data);
      return data;
    } catch (err) {
      setLifecycle(null);
      setError(getApiErrorMessage(err));
      return null;
    } finally {
      setLoading(false);
    }
  }, [orderId, headersKey]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  return { lifecycle, loading, error, reload };
}
