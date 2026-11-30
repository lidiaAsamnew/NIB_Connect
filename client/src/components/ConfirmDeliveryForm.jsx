// Student 3: reusable OTP form for the delivery handshake.
//
// Student 1 (beneficiary UI) can drop this in as-is:
//   <ConfirmDeliveryForm orderId={order.id} onCleared={(result) => showReceipt(result)} />
//
// It calls POST /api/orders/:id/confirm-delivery and shows the server's message on failure
// ("Invalid OTP. Please try again.", "OTP expired.", "Order has already been verified and cleared.", ...).
// `requestConfig` is optional (internal test pages only).
import { useState } from "react";
import { clearingService } from "../services/clearingService";
import { getApiErrorMessage } from "../services/orderLifecycleService";

export default function ConfirmDeliveryForm({ orderId, onCleared, requestConfig, className = "" }) {
  const [otp, setOtp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const valid = /^\d{6}$/.test(otp);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!valid || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await clearingService.confirmDelivery(orderId, otp, requestConfig);
      setOtp("");
      onCleared?.(res.data, res.message);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={className}>
      <label className="block text-sm font-medium" htmlFor={`otp-${orderId}`}>
        Delivery OTP (6 digits)
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={`otp-${orderId}`}
          className="w-40 rounded border border-gray-300 px-2 py-1 font-mono tracking-widest"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="••••••"
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
        <button
          type="submit"
          disabled={!valid || submitting}
          className="rounded bg-green-700 px-4 py-1.5 text-sm text-white hover:bg-green-800 disabled:opacity-50"
        >
          {submitting ? "Confirming…" : "Confirm delivery"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded border border-red-600 bg-red-50 p-2 text-sm text-red-900">
          {error}
        </p>
      )}
    </form>
  );
}
