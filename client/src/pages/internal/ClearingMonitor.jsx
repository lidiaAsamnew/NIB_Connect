// /internal/clearing-monitor: Student 3's developer/operator page (Week 4).
//
// Shows orders awaiting the delivery handshake, recently cleared orders and escrow
// transactions; lets a tester confirm delivery with the OTP and view the clearing receipt.
// Reusable pieces: ConfirmDeliveryForm, ClearingReceipt, EscrowTransactionsTable, clearingService.
//
// Uses the TEMPORARY x-user-id dev login. Choose "Logged-in user" once Student 4's JWT is merged.
// The mock OTP section only exists in development builds (import.meta.env.DEV).
import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import ConfirmDeliveryForm from "../../components/ConfirmDeliveryForm";
import ClearingReceipt from "../../components/ClearingReceipt";
import EscrowTransactionsTable from "../../components/EscrowTransactionsTable";
import { clearingService } from "../../services/clearingService";
import { reconciliationService } from "../../services/reconciliationService";
import { getApiErrorMessage, orderLifecycleService } from "../../services/orderLifecycleService";
import { formatETB } from "../../utils/money";
import { formatDateTime } from "../../utils/orderLifecycle";

const IS_DEV = import.meta.env.DEV;
const LOGGED_IN = "";
const buttonClass = "rounded bg-blue-700 px-3 py-1.5 text-sm text-white hover:bg-blue-800 disabled:opacity-50";
const linkButton = "text-sm text-blue-700 underline hover:text-blue-900";

function Card({ title, children, actions }) {
  return (
    <section className="mb-6 rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function OrdersTable({ orders, emptyText, renderAction, showOtp }) {
  if (!orders.length) return <p className="text-sm text-gray-600">{emptyText}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-300 text-gray-600">
          <tr>
            <th className="py-1 pr-3">Order</th>
            <th className="py-1 pr-3">Startup</th>
            <th className="py-1 pr-3">Supplier</th>
            <th className="py-1 pr-3 text-right">Net</th>
            {showOtp ? (
              <>
                <th className="py-1 pr-3">OTP expires</th>
                <th className="py-1 pr-3">Failed tries</th>
              </>
            ) : (
              <th className="py-1 pr-3">Cleared at</th>
            )}
            <th className="py-1" />
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id} className="border-b border-gray-100">
              <td className="py-1 pr-3 font-mono text-xs" title={o.id}>{o.id.slice(0, 8)}…</td>
              <td className="py-1 pr-3">{o.startupBusinessName}</td>
              <td className="py-1 pr-3">{o.supplierCompanyName}</td>
              <td className="py-1 pr-3 text-right whitespace-nowrap">{formatETB(o.netAmountToPay)}</td>
              {showOtp ? (
                <>
                  <td className="py-1 pr-3 whitespace-nowrap">
                    {formatDateTime(o.otpExpiresAt)}{" "}
                    {o.otpExpired && <span className="rounded bg-red-100 px-1 text-xs text-red-800">Expired</span>}
                  </td>
                  <td className="py-1 pr-3">{o.failedAttempts}</td>
                </>
              ) : (
                <td className="py-1 pr-3 whitespace-nowrap">{formatDateTime(o.clearedAt)}</td>
              )}
              <td className="py-1 text-right">{renderAction(o)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ClearingMonitor() {
  const [users, setUsers] = useState([]);
  const [actingUserId, setActingUserId] = useState(LOGGED_IN);
  const [overview, setOverview] = useState({ awaitingHandshake: [], recentlyCleared: [] });
  const [transactions, setTransactions] = useState([]);
  const [loadError, setLoadError] = useState("");

  const [selectedId, setSelectedId] = useState("");
  const [devOtp, setDevOtp] = useState(null);
  const [success, setSuccess] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [receiptError, setReceiptError] = useState("");
  const [notice, setNotice] = useState(null);

  const operator = users.find((u) => u.role === "NIB_SYSTEM_OPERATOR");
  // Lists are operator/EU data, so in dev they are always read as the operator
  const overseerConfig = operator ? { headers: { "x-user-id": operator.id } } : undefined;
  const actingConfig = actingUserId ? { headers: { "x-user-id": actingUserId } } : undefined;
  const operatorId = operator?.id;

  const refresh = useCallback(async () => {
    const config = operatorId ? { headers: { "x-user-id": operatorId } } : undefined;
    try {
      const [ov, tx] = await Promise.all([
        clearingService.getClearingOverview(config),
        clearingService.listEscrowTransactions({ limit: 20 }, config),
      ]);
      setOverview(ov);
      setTransactions(tx.data);
      setLoadError("");
    } catch (err) {
      setLoadError(getApiErrorMessage(err));
    }
  }, [operatorId]);

  useEffect(() => {
    api
      .get("/dev/tester-data")
      .then((res) => {
        const list = res.data.data.users;
        setUsers(list);
        // Default: test as the beneficiary (the real-world confirmer)
        const owner = list.find((u) => u.role === "WOMEN_STARTUP_OWNER");
        if (owner) setActingUserId(owner.id);
      })
      .catch(() => {}); // dev helpers are off in production; JWT login is used instead
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  function selectOrder(id) {
    setSelectedId(id);
    setNotice(null);
    setDevOtp(null);
    setSuccess("");
    setReceipt(null);
    setReceiptError("");
  }

  async function showReceipt(orderId) {
    selectOrder(orderId);
    try {
      setReceipt(await clearingService.getClearingReceipt(orderId, overseerConfig));
    } catch (err) {
      setReceiptError(getApiErrorMessage(err));
    }
  }

  async function fetchDevOtp() {
    try {
      const data = await orderLifecycleService.getDevMockOtp(selectedId, overseerConfig);
      setDevOtp({ ok: true, otp: data.otp });
    } catch (err) {
      setDevOtp({ ok: false, message: getApiErrorMessage(err) });
    }
  }

  // Week 5: operator retry-clearing = issue a new OTP for an expired/locked handshake
  async function reissueOtp(orderId) {
    selectOrder(orderId);
    try {
      const res = await reconciliationService.retryClearing(orderId, overseerConfig);
      setNotice({ ok: true, message: res.message });
    } catch (err) {
      setNotice({ ok: false, message: getApiErrorMessage(err) });
    }
    refresh();
  }

  async function handleCleared(result, message) {
    setSuccess(`${message} Reference ${result.clearingReference}, ${formatETB(result.settledAmount)} settled.`);
    setDevOtp(null);
    try {
      setReceipt(await clearingService.getClearingReceipt(result.orderId, overseerConfig));
    } catch (err) {
      setReceiptError(getApiErrorMessage(err));
    }
    refresh();
  }

  const selectedAwaiting = overview.awaitingHandshake.find((o) => o.id === selectedId);

  return (
    <div className="mx-auto max-w-5xl p-4 text-gray-900">
      <h1 className="mb-1 text-2xl font-bold">Clearing Monitor (internal)</h1>
      <p className="mb-4 text-sm text-gray-600">
        Student 3 test page for the Cryptographic Handshake Gateway: DELIVERED_PENDING_HANDSHAKE → OTP verified →
        VERIFIED_AND_CLEARED, voucher REDEEMED_AND_SETTLED, escrow DEBIT + CREDIT, mock NIB reference.
      </p>

      <label className="mb-4 block max-w-md text-sm">
        Confirm delivery as
        <select
          className="w-full rounded border border-gray-300 px-2 py-1"
          value={actingUserId}
          onChange={(e) => setActingUserId(e.target.value)}
        >
          <option value={LOGGED_IN}>Logged-in user (JWT, no dev header)</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.fullName} ({u.role})
            </option>
          ))}
        </select>
      </label>

      {notice && (
        <p
          className={`mb-4 rounded border p-2 text-sm ${
            notice.ok ? "border-green-700 bg-green-50 text-green-900" : "border-red-600 bg-red-50 text-red-900"
          }`}
        >
          {notice.message}
        </p>
      )}

      {loadError && (
        <p className="mb-4 rounded border border-red-600 bg-red-50 p-2 text-sm text-red-900">{loadError}</p>
      )}

      <Card
        title={`Awaiting handshake (${overview.awaitingHandshake.length})`}
        actions={<button className={buttonClass} onClick={refresh} type="button">Refresh</button>}
      >
        <OrdersTable
          orders={overview.awaitingHandshake}
          showOtp
          emptyText="No orders are waiting for the delivery OTP."
          renderAction={(o) => (
            <span className="flex justify-end gap-3 whitespace-nowrap">
              <button className={linkButton} type="button" onClick={() => selectOrder(o.id)}>
                {selectedId === o.id ? "Selected" : "Confirm…"}
              </button>
              {(o.otpExpired || o.failedAttempts > 0) && (
                <button
                  className={linkButton}
                  type="button"
                  title="Operator: issue a new OTP (expired or locked). No payment happens until the beneficiary confirms."
                  onClick={() => reissueOtp(o.id)}
                >
                  Reissue OTP
                </button>
              )}
            </span>
          )}
        />
      </Card>

      {selectedId && (selectedAwaiting || success || receipt || receiptError) && (
        <Card title={`Order ${selectedId.slice(0, 8)}…`}>
          {selectedAwaiting && !success && (
            <>
              <ConfirmDeliveryForm
                key={selectedId}
                orderId={selectedId}
                requestConfig={actingConfig}
                onCleared={handleCleared}
              />
              {IS_DEV && (
                <div className="mt-4 rounded border border-dashed border-amber-500 bg-amber-50 p-3 text-sm">
                  <p className="mb-2 font-semibold text-amber-900">Development only, hidden in production builds</p>
                  <button className={buttonClass} type="button" onClick={fetchDevOtp} disabled={!operator}>
                    Show mock OTP
                  </button>
                  {devOtp &&
                    (devOtp.ok ? (
                      <p className="mt-2">
                        Development Mock OTP: <span className="font-mono text-lg font-bold">{devOtp.otp}</span>
                      </p>
                    ) : (
                      <p className="mt-2 text-red-800">{devOtp.message}</p>
                    ))}
                </div>
              )}
            </>
          )}
          {success && (
            <p className="mb-3 rounded border border-green-700 bg-green-50 p-2 text-sm text-green-900">{success}</p>
          )}
          {receiptError && <p className="text-sm text-red-800">{receiptError}</p>}
          <ClearingReceipt receipt={receipt} className="mt-3" />
        </Card>
      )}

      <Card title={`Recently cleared (${overview.recentlyCleared.length})`}>
        <OrdersTable
          orders={overview.recentlyCleared}
          emptyText="No cleared orders yet."
          renderAction={(o) => (
            <button className={linkButton} type="button" onClick={() => showReceipt(o.id)}>
              Receipt
            </button>
          )}
        />
      </Card>

      <Card title="Recent escrow transactions">
        <EscrowTransactionsTable transactions={transactions} />
      </Card>
    </div>
  );
}
