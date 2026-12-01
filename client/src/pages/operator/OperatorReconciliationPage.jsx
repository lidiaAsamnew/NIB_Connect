import { useEffect, useState } from "react";
import { operationsService } from "../../services/operationsService";

function formatMoney(value) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "ETB",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "—";
}

function formatLabel(value) {
  return value.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function getMismatchDetails(mismatch) {
  return Object.entries(mismatch)
    .filter(([key, value]) => ![
      "type", "description", "detectedAt", "orderId", "voucherId", "waitingSince",
    ].includes(key) && value !== null && value !== undefined)
    .map(([key, value]) => `${formatLabel(key)}: ${value}`)
    .join(" · ");
}

export default function OperatorReconciliationPage() {
  const [report, setReport] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    operationsService.getReconciliation()
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || "Reconciliation data could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  function refresh() {
    setIsLoading(true);
    setError("");
    setRefreshKey((key) => key + 1);
  }

  return (
    <section className="ops-page">
      <header className="ops-page-heading">
        <div>
          <p className="eyebrow">Read-only financial monitoring</p>
          <h1>Reconciliation</h1>
          <p className="ops-subtitle">
            Compare voucher, order, and escrow records. This view cannot edit financial data.
          </p>
        </div>
        <button className="quiet-button" type="button" disabled={isLoading} onClick={refresh}>
          {isLoading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error && <p className="ops-error" role="alert">{error}</p>}
      {isLoading && !report ? (
        <p className="ops-state" role="status">Loading reconciliation report…</p>
      ) : report && (
        <>
          <div className="ops-metric-grid">
            <article className={`ops-metric-card ${report.balanced ? "tone-green" : "tone-red"}`}>
              <span>Financial records</span>
              <strong>{report.balanced ? "Balanced" : "Issues found"}</strong>
            </article>
            <article className="ops-metric-card tone-amber">
              <span>Reconciliation issues</span>
              <strong>{report.mismatches.length}</strong>
            </article>
            <article className="ops-metric-card tone-blue">
              <span>Pending handshakes</span>
              <strong>{report.pendingHandshakeOrders}</strong>
            </article>
            <article className="ops-metric-card tone-green">
              <span>Cleared net value</span>
              <strong>{formatMoney(report.totals.clearedNetETB)}</strong>
            </article>
          </div>

          <div className="ops-overview" aria-label="Reconciliation totals">
            <div><span>Committed vouchers</span><strong>{report.committedVouchers}</strong></div>
            <div><span>Open orders</span><strong>{report.placedOrders + report.dispatchedOrders + report.pendingHandshakeOrders}</strong></div>
            <div><span>Escrow debits</span><strong>{report.escrowDebits}</strong></div>
            <div><span>Escrow credits</span><strong>{report.escrowCredits}</strong></div>
            <div><span>Last checked</span><strong>{formatDate(report.generatedAt)}</strong></div>
          </div>

          <section className="ops-panel">
            <header className="ops-panel-heading">
              <div>
                <p className="eyebrow">Read-only issue list</p>
                <h2>Reconciliation issues</h2>
              </div>
              <span className="ops-panel-caption">
                Pending handshakes are flagged after {report.thresholdMinutes} minutes.
              </span>
            </header>
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th scope="col">Detected</th>
                    <th scope="col">Issue</th>
                    <th scope="col">Order</th>
                    <th scope="col">Voucher</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {report.mismatches.map((mismatch, index) => (
                    <tr key={`${mismatch.type}-${mismatch.orderId || mismatch.voucherId || index}`}>
                      <td>{formatDate(mismatch.detectedAt)}</td>
                      <td>
                        <strong>{formatLabel(mismatch.type)}</strong>
                        <p>{mismatch.description}</p>
                      </td>
                      <td className="ops-id-cell">{mismatch.orderId || "—"}</td>
                      <td className="ops-id-cell">{mismatch.voucherId || "—"}</td>
                      <td>
                        {getMismatchDetails(mismatch)}
                        {mismatch.waitingSince && <p>Waiting since {formatDate(mismatch.waitingSince)}</p>}
                      </td>
                    </tr>
                  ))}
                  {report.mismatches.length === 0 && (
                    <tr><td className="ops-empty-cell" colSpan="5">No reconciliation issues found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          {error && report && <p className="ops-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
