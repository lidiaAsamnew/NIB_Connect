// Student 3: reusable order status timeline.
//
// Pure display component: give it the `data` object from
// GET /api/orders/:id/lifecycle and it draws the timeline. It does no fetching,
// so any page (beneficiary, supplier, operator) can use it:
//
//   import OrderTimeline from "../../components/OrderTimeline";
//   import { useOrderLifecycle } from "../../hooks/useOrderLifecycle";
//   const { lifecycle } = useOrderLifecycle(orderId);
//   return <OrderTimeline lifecycle={lifecycle} />;
//
// It never shows the OTP (the API never sends it), only its expiry.
import { ORDER_STEPS, formatDateTime } from "../utils/orderLifecycle";

function StepDetails({ event, now }) {
  if (!event) return null;
  if (event.status === "DISPATCHED_IN_TRANSIT" && event.waybillCode) {
    return (
      <p className="text-sm text-gray-700">
        Waybill: <span className="font-mono">{event.waybillCode}</span>
      </p>
    );
  }
  if (event.status === "DELIVERED_PENDING_HANDSHAKE" && event.otpExpiresAt) {
    const expired = new Date(event.otpExpiresAt) < now;
    return (
      <p className="text-sm text-gray-700">
        OTP expires at: {formatDateTime(event.otpExpiresAt)}{" "}
        <span
          className={`ml-1 rounded px-1.5 py-0.5 text-xs font-semibold ${
            expired ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"
          }`}
        >
          {expired ? "Expired" : "Active"}
        </span>
      </p>
    );
  }
  return null;
}

export default function OrderTimeline({ lifecycle, showHandshakeAttempts = true, className = "" }) {
  if (!lifecycle) return null;

  const now = new Date();
  const events = Object.fromEntries((lifecycle.timeline || []).map((e) => [e.status, e]));
  const cancelled = events.CANCELLED;
  const attempts = lifecycle.handshakeAttempts || [];

  return (
    <div className={className}>
      <h3 className="mb-3 text-base font-semibold">Order Status Timeline</h3>
      <ol className="relative ml-2 border-l-2 border-gray-200">
        {ORDER_STEPS.map((step) => {
          const event = events[step.status];
          const isCurrent = lifecycle.currentStatus === step.status;
          const dot = event
            ? isCurrent
              ? "bg-blue-600 ring-4 ring-blue-100"
              : "bg-green-600"
            : "bg-gray-300";
          return (
            <li key={step.status} className="mb-5 ml-5" aria-current={isCurrent ? "step" : undefined}>
              <span className={`absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full ${dot}`} />
              <p className={`font-mono text-sm ${event ? "font-semibold text-gray-900" : "text-gray-400"}`}>
                {step.status}
              </p>
              <p className={`text-sm ${event ? "text-gray-700" : "text-gray-400"}`}>
                {event ? formatDateTime(event.at) : step.label}
              </p>
              <StepDetails event={event} now={now} />
            </li>
          );
        })}
        {cancelled && (
          <li className="mb-5 ml-5">
            <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-red-600" />
            <p className="font-mono text-sm font-semibold text-red-800">CANCELLED</p>
            <p className="text-sm text-gray-700">{formatDateTime(cancelled.at)}</p>
            {cancelled.reason && <p className="text-sm text-gray-700">Reason: {cancelled.reason}</p>}
          </li>
        )}
      </ol>

      {showHandshakeAttempts && attempts.length > 0 && (
        <div className="mt-2">
          <h4 className="mb-2 text-sm font-semibold">OTP confirmation attempts</h4>
          <ul className="space-y-1 text-sm">
            {attempts.map((a) => (
              <li key={a.id} className={a.success ? "text-green-800" : "text-red-800"}>
                {a.success ? "✔" : "✖"} {formatDateTime(a.attemptedAt)}: {a.message || (a.success ? "Accepted" : "Rejected")}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
