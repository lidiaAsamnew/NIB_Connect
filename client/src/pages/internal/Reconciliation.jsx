// /internal/reconciliation: Student 3's operator page (Week 5).
//
// Reconciliation summary + mismatch list, and the EU MEAL reports (weekly allocation stream,
// sector / region / status summaries) with CSV download. Supports Student 4's admin panel and
// Student 5's EU dashboard, which can call the same services (services/reconciliationService.js).
//
// Uses the TEMPORARY x-user-id dev login as the operator. With Student 4's JWT login merged, the
// dev header is skipped and the logged-in operator / EU officer token is used instead.
import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import { euReportsService, reconciliationService } from "../../services/reconciliationService";
import { getApiErrorMessage } from "../../services/orderLifecycleService";
import { downloadCsv } from "../../utils/downloadCsv";
import { formatETB } from "../../utils/money";
import { formatDateTime } from "../../utils/orderLifecycle";

const buttonClass = "rounded bg-blue-700 px-3 py-1.5 text-sm text-white hover:bg-blue-800 disabled:opacity-50";
const smallButton = "rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100";

function Card({ title, children, actions }) {
  return (
    <section className="mb-6 rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, tone = "default" }) {
  const tones = {
    default: "border-gray-200",
    good: "border-green-600 bg-green-50",
    bad: "border-red-600 bg-red-50",
  };
  return (
    <div className={`rounded border p-3 ${tones[tone]}`}>
      <div className="text-xs text-gray-600">{label}</div>
      <div className="text-xl font-semibold">{value}</div>
    </div>
  );
}

// columns: [key, label, kind?] where kind "money" formats ETB and right-aligns
function Table({ rows, columns, emptyText = "No data." }) {
  if (!rows?.length) return <p className="text-sm text-gray-600">{emptyText}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-300 text-gray-600">
          <tr>
            {columns.map(([key, label, kind]) => (
              <th key={key} className={`py-1 pr-3 ${kind === "money" || kind === "num" ? "text-right" : ""}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-gray-100 align-top">
              {columns.map(([key, , kind]) => (
                <td
                  key={key}
                  className={`py-1 pr-3 ${kind === "money" || kind === "num" ? "text-right whitespace-nowrap" : ""} ${
                    kind === "mono" ? "font-mono text-xs break-all" : ""
                  }`}
                >
                  {kind === "money" ? formatETB(r[key]) : r[key] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const WEEKLY_COLUMNS = [
  ["euReportingWeek", "EU reporting week"],
  ["marketSector", "Market sector"],
  ["grossVoucherValueETB", "Gross voucher value", "money"],
  ["socioEconomicSavingsETB", "Socio-economic savings", "money"],
  ["clearedETB", "Cleared", "money"],
];
const WEEKLY_CSV = [
  ["euReportingWeek", "EU_Reporting_Week"],
  ["marketSector", "Market_Sector"],
  ["grossVoucherValueETB", "Gross_Voucher_Value_ETB"],
  ["socioEconomicSavingsETB", "Socio_Economic_Savings_ETB"],
  ["clearedETB", "Cleared_ETB"],
];
const groupColumns = (key, label) => [
  [key, label],
  ["totalOrders", "Orders", "num"],
  ["clearedOrders", "Cleared", "num"],
  ["cancelledOrders", "Cancelled", "num"],
  ["startups", "Startups", "num"],
  ["grossValue", "Gross value", "money"],
  ["savings", "Savings", "money"],
  ["clearedETB", "Cleared", "money"],
];

export default function Reconciliation() {
  const [operatorId, setOperatorId] = useState(null);
  const [recon, setRecon] = useState(null);
  const [reports, setReports] = useState({ weekly: [], sector: [], region: [], status: [] });
  const [filters, setFilters] = useState({ startDate: "", endDate: "", excludeCancelled: false });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .get("/dev/tester-data")
      .then((res) => setOperatorId(res.data.data.users.find((u) => u.role === "NIB_SYSTEM_OPERATOR")?.id || ""))
      .catch(() => setOperatorId("")); // production: no dev helpers, the JWT is used
  }, []);

  const refresh = useCallback(async () => {
    if (operatorId === null) return; // still finding out which login to use
    const config = operatorId ? { headers: { "x-user-id": operatorId } } : undefined;
    const params = {};
    if (filters.startDate) params.startDate = filters.startDate;
    if (filters.endDate) params.endDate = filters.endDate;
    if (filters.excludeCancelled) params.excludeCancelled = "true";
    setLoading(true);
    try {
      const [r, weekly, sector, region, status] = await Promise.all([
        reconciliationService.getReconciliation(config),
        euReportsService.weeklyAllocationStream(params, config),
        euReportsService.sectorSummary(params, config),
        euReportsService.regionSummary(params, config),
        euReportsService.orderStatusSummary(params, config),
      ]);
      setRecon(r);
      setReports({ weekly, sector, region, status });
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [operatorId, filters]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const mismatches = recon?.mismatches ?? [];

  return (
    <div className="mx-auto max-w-6xl p-4 text-gray-900">
      <h1 className="mb-1 text-2xl font-bold">Reconciliation &amp; EU Reporting (internal)</h1>
      <p className="mb-4 text-sm text-gray-600">
        Student 3 operator page: checks that vouchers, orders and escrow agree, and shows the EU MEAL reporting
        data (blueprint section 4) from real database records.
      </p>

      <div className="mb-4 flex flex-wrap items-end gap-3 text-sm">
        <label>
          From
          <input
            type="date"
            className="block rounded border border-gray-300 px-2 py-1"
            value={filters.startDate}
            onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
          />
        </label>
        <label>
          To
          <input
            type="date"
            className="block rounded border border-gray-300 px-2 py-1"
            value={filters.endDate}
            onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
          />
        </label>
        <label className="flex items-center gap-1 pb-1">
          <input
            type="checkbox"
            checked={filters.excludeCancelled}
            onChange={(e) => setFilters((f) => ({ ...f, excludeCancelled: e.target.checked }))}
          />
          Exclude cancelled orders from reports
        </label>
        <button className={buttonClass} type="button" onClick={refresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && <p className="mb-4 rounded border border-red-600 bg-red-50 p-2 text-sm text-red-900">{error}</p>}

      {recon && (
        <Card
          title="Escrow reconciliation"
          actions={<span className="text-xs text-gray-600">Generated {formatDateTime(recon.generatedAt)}</span>}
        >
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              label="Status"
              value={recon.balanced ? "Balanced ✔" : `${mismatches.length} mismatch(es)`}
              tone={recon.balanced ? "good" : "bad"}
            />
            <Stat label="Vouchers committed to orders" value={recon.committedVouchers} />
            <Stat label="Orders placed" value={recon.placedOrders} />
            <Stat label="Orders dispatched" value={recon.dispatchedOrders} />
            <Stat label="Awaiting handshake" value={recon.pendingHandshakeOrders} />
            <Stat label="Verified & cleared" value={recon.clearedOrders} />
            <Stat label="Cancelled" value={recon.cancelledOrders} />
            <Stat label="Escrow DEBIT / CREDIT rows" value={`${recon.escrowDebits} / ${recon.escrowCredits}`} />
            <Stat label="Cleared net (orders)" value={formatETB(recon.totals.clearedNetETB)} />
            <Stat label="Escrow DEBIT total" value={formatETB(recon.totals.escrowDebitETB)} />
            <Stat label="Escrow CREDIT total" value={formatETB(recon.totals.escrowCreditETB)} />
            <Stat label="Still held in escrow" value={formatETB(recon.totals.inEscrowETB)} />
          </div>
          <h3 className="mb-2 text-sm font-semibold">Mismatches</h3>
          <Table
            rows={mismatches}
            emptyText="No mismatches: every voucher, order and escrow record agrees."
            columns={[
              ["type", "Type", "mono"],
              ["description", "What it means"],
              ["orderId", "Order", "mono"],
              ["voucherId", "Voucher", "mono"],
            ]}
          />
        </Card>
      )}

      <Card
        title="Weekly allocation stream (EU MEAL)"
        actions={
          <button
            className={smallButton}
            type="button"
            disabled={!reports.weekly.length}
            onClick={() => downloadCsv("weekly-allocation-stream.csv", reports.weekly, WEEKLY_CSV)}
          >
            Download CSV
          </button>
        }
      >
        <Table rows={reports.weekly} columns={WEEKLY_COLUMNS} emptyText="No orders in this period." />
      </Card>

      <div className="grid gap-0 lg:grid-cols-2 lg:gap-6">
        <Card
          title="Sector summary"
          actions={
            <button
              className={smallButton}
              type="button"
              disabled={!reports.sector.length}
              onClick={() =>
                downloadCsv("sector-summary.csv", reports.sector, groupColumns("sector", "Sector").map(([k, l]) => [k, l]))
              }
            >
              CSV
            </button>
          }
        >
          <Table rows={reports.sector} columns={groupColumns("sector", "Sector")} />
        </Card>
        <Card
          title="Region summary"
          actions={
            <button
              className={smallButton}
              type="button"
              disabled={!reports.region.length}
              onClick={() =>
                downloadCsv("region-summary.csv", reports.region, groupColumns("region", "Region").map(([k, l]) => [k, l]))
              }
            >
              CSV
            </button>
          }
        >
          <Table rows={reports.region} columns={groupColumns("region", "Region")} />
        </Card>
      </div>

      <Card title="Orders by status">
        <Table
          rows={reports.status}
          columns={[
            ["status", "Status", "mono"],
            ["orders", "Orders", "num"],
            ["grossValue", "Gross value", "money"],
            ["netValue", "Net value", "money"],
          ]}
        />
      </Card>
    </div>
  );
}
