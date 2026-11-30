// /internal/order-lifecycle: Student 3's developer/operator test page (Week 3).
//
// Not a real user page. The reusable pieces live elsewhere so the real pages can use them:
//   components/OrderTimeline.jsx     - the timeline display
//   hooks/useOrderLifecycle.js       - fetching
//   services/orderLifecycleService.js - API calls
//
// "Test as" lets you pick a seeded user via the TEMPORARY x-user-id header. Choose
// "Logged-in user" once Student 4's JWT login is merged: then no header is sent and
// the token from the shared api.js interceptor is used instead.
import { useEffect, useState } from "react";
import api from "../../services/api";
import OrderTimeline from "../../components/OrderTimeline";
import { formatDateTime } from "../../utils/orderLifecycle";
import { useOrderLifecycle } from "../../hooks/useOrderLifecycle";
import { getApiErrorMessage, orderLifecycleService } from "../../services/orderLifecycleService";
import { reconciliationService } from "../../services/reconciliationService";

const IS_DEV = import.meta.env.DEV; // false in `vite build` (production)
const LOGGED_IN = "";

const inputClass = "w-full rounded border border-gray-300 px-2 py-1";
const buttonClass = "rounded bg-blue-700 px-3 py-1.5 text-sm text-white hover:bg-blue-800 disabled:opacity-50";

function Card({ title, children }) {
  return (
    <section className="mb-6 rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function OrderLifecycle() {
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [actingUserId, setActingUserId] = useState(LOGGED_IN);
  const [orderIdInput, setOrderIdInput] = useState("");
  const [orderId, setOrderId] = useState("");
  const [actionResult, setActionResult] = useState(null);
  const [rejected, setRejected] = useState([]); // invalid transition attempts this session
  const [devOtp, setDevOtp] = useState(null);
  const [cancelReason, setCancelReason] = useState("Beneficiary changed order requirement.");

  const headers = actingUserId ? { "x-user-id": actingUserId } : undefined;
  const { lifecycle, loading, error, reload } = useOrderLifecycle(orderId, { headers });

  const actingUser = users.find((u) => u.id === actingUserId);
  const operator = users.find((u) => u.role === "NIB_SYSTEM_OPERATOR");

  async function loadTesterData() {
    try {
      const res = await api.get("/dev/tester-data");
      setUsers(res.data.data.users);
      setOrders(res.data.data.orders || []);
      return res.data.data.users;
    } catch {
      return []; // dev helpers are off in production; the page still works with a JWT
    }
  }

  useEffect(() => {
    // setState happens after the request finishes, not synchronously
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTesterData().then((list) => {
      const operatorUser = list.find((u) => u.role === "NIB_SYSTEM_OPERATOR");
      if (operatorUser) setActingUserId(operatorUser.id);
    });
  }, []);

  function showOrder(id) {
    const trimmed = id.trim();
    setOrderIdInput(trimmed);
    setOrderId(trimmed);
    setActionResult(null);
    setDevOtp(null);
  }

  async function runAction(kind) {
    if (!orderId) return;
    const config = headers ? { headers } : undefined;
    const actions = {
      dispatch: (id, c) => orderLifecycleService.dispatch(id, c),
      "mark-arrived": (id, c) => orderLifecycleService.markArrived(id, c),
      cancel: (id, c) => reconciliationService.cancelOrder(id, cancelReason, c),
    };
    const fn = actions[kind];
    try {
      const res = await fn(orderId, config);
      setActionResult({ ok: true, message: res.message });
    } catch (err) {
      const message = getApiErrorMessage(err);
      setActionResult({ ok: false, status: err.response?.status, message });
      setRejected((list) => [
        { at: new Date(), action: kind, orderId, from: lifecycle?.currentStatus, message },
        ...list,
      ]);
    }
    await reload();
    loadTesterData();
  }

  async function fetchDevOtp() {
    if (!operator) return;
    try {
      const data = await orderLifecycleService.getDevMockOtp(orderId, {
        headers: { "x-user-id": operator.id },
      });
      setDevOtp({ ok: true, ...data });
    } catch (err) {
      setDevOtp({ ok: false, message: getApiErrorMessage(err) });
    }
  }

  return (
    <div className="mx-auto max-w-4xl p-4 text-gray-900">
      <h1 className="mb-1 text-2xl font-bold">Order Lifecycle (internal)</h1>
      <p className="mb-6 text-sm text-gray-600">
        Student 3 test page for the order state machine: PLACED → DISPATCHED_IN_TRANSIT →
        DELIVERED_PENDING_HANDSHAKE → VERIFIED_AND_CLEARED.
      </p>

      <Card title="1. Choose an order">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Test as
            <select className={inputClass} value={actingUserId} onChange={(e) => setActingUserId(e.target.value)}>
              <option value={LOGGED_IN}>Logged-in user (JWT, no dev header)</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.role})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Recent orders
            <select className={inputClass} value="" onChange={(e) => e.target.value && showOrder(e.target.value)}>
              <option value="">Pick an order…</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.status} · {o.id.slice(0, 8)}… · {formatDateTime(o.createdAt)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            showOrder(orderIdInput);
          }}
        >
          <input
            className={inputClass}
            placeholder="Order ID"
            value={orderIdInput}
            onChange={(e) => setOrderIdInput(e.target.value)}
          />
          <button className={buttonClass} type="submit" disabled={!orderIdInput.trim()}>
            Fetch lifecycle
          </button>
        </form>
      </Card>

      {orderId && (
        <Card title="2. Lifecycle">
          {loading && <p className="text-sm text-gray-600">Loading…</p>}
          {error && <p className="rounded border border-red-600 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
          {lifecycle && (
            <>
              <p className="mb-3 text-sm">
                Order <span className="font-mono">{lifecycle.orderId}</span>, current status{" "}
                <span className="font-mono font-semibold">{lifecycle.currentStatus}</span>
              </p>
              <OrderTimeline lifecycle={lifecycle} />
            </>
          )}
          <button className={`${buttonClass} mt-2`} type="button" onClick={reload}>
            Refresh
          </button>
        </Card>
      )}

      {orderId && (
        <Card title="3. Actions">
          <p className="mb-3 text-sm text-gray-600">
            Only the order's own supplier (TIER1_SUPPLIER) may do these. Try them as other users or in the
            wrong status to see the state machine block them.
            {actingUser && actingUser.role !== "TIER1_SUPPLIER" && (
              <span className="ml-1 font-semibold text-amber-700">
                You are testing as {actingUser.role}: expect 403.
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={buttonClass} type="button" onClick={() => runAction("dispatch")}>
              Dispatch (PLACED → DISPATCHED_IN_TRANSIT)
            </button>
            <button className={buttonClass} type="button" onClick={() => runAction("mark-arrived")}>
              Mark arrived (→ DELIVERED_PENDING_HANDSHAKE)
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-gray-200 pt-3">
            <label className="min-w-64 flex-1 text-sm">
              Cancel reason (owner startup, the order's supplier, or operator; PLACED orders only)
              <input
                className={inputClass}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </label>
            <button
              className="rounded bg-red-700 px-3 py-1.5 text-sm text-white hover:bg-red-800 disabled:opacity-50"
              type="button"
              disabled={cancelReason.trim().length < 3}
              onClick={() => runAction("cancel")}
            >
              Cancel order (→ CANCELLED, voucher released, stock restored)
            </button>
          </div>
          {actionResult && (
            <div
              className={`mt-3 rounded border p-2 text-sm ${
                actionResult.ok ? "border-green-600 bg-green-50 text-green-900" : "border-red-600 bg-red-50 text-red-900"
              }`}
            >
              <span className="font-semibold">
                {actionResult.ok ? "Success" : `Blocked${actionResult.status ? ` (HTTP ${actionResult.status})` : ""}`}
              </span>
              : {actionResult.message}
            </div>
          )}

          {rejected.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1 text-sm font-semibold">Invalid transition attempts (this session)</h3>
              <ul className="space-y-1 text-sm text-red-800">
                {rejected.map((r, i) => (
                  <li key={i}>
                    {formatDateTime(r.at)}: {r.action} on {r.orderId.slice(0, 8)}… from {r.from || "?"}: {r.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {IS_DEV && orderId && lifecycle?.currentStatus === "DELIVERED_PENDING_HANDSHAKE" && (
        <Card title="Development only: mock OTP">
          <p className="mb-2 text-sm text-gray-600">
            Hidden in production builds. The plain OTP is never stored in MySQL; the server keeps it in memory
            until it restarts.
          </p>
          <button className={buttonClass} type="button" onClick={fetchDevOtp} disabled={!operator}>
            Show mock OTP
          </button>
          {devOtp &&
            (devOtp.ok ? (
              <p className="mt-2 text-sm">
                Development Mock OTP: <span className="font-mono text-lg font-bold">{devOtp.otp}</span> (sent to{" "}
                {devOtp.sentTo})
              </p>
            ) : (
              <p className="mt-2 text-sm text-red-800">{devOtp.message}</p>
            ))}
        </Card>
      )}
    </div>
  );
}
