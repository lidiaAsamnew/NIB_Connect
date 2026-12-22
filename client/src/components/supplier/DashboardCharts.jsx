import { orderStatuses, statusLabels, formatEtb } from "../../utils/supplierOrderView";

const colors = ["#a2aeb1", "#438be3", "#ed932f", "#00a46b"];

export function OrderStatusChart({ counts }) {
  const statuses = [...orderStatuses, ...(counts.CANCELLED ? ["CANCELLED"] : [])];
  const palette = [...colors, "#bd7777"];
  const total = statuses.reduce((sum, status) => sum + (counts[status] || 0), 0);
  let position = 0;
  const stops = statuses.map((status, i) => {
    const start = position;
    position += total ? (counts[status] || 0) / total * 100 : 0;
    return palette[i] + " " + start + "% " + position + "%";
  });
  return <div className="sd-status-chart">
    <div className="sd-donut" style={{ background: total ? "conic-gradient(" + stops.join(",") + ")" : "#e3eae6" }} role="img" aria-label={"Order status chart, " + total + " orders"}>
      <div><strong>{total}</strong><span>Total Orders</span></div>
    </div>
    <ul>{statuses.map((status, i) => <li key={status}><i style={{ background: palette[i] }} /><span>{statusLabels[status] || "Cancelled"}</span><strong>{counts[status] || 0}</strong></li>)}</ul>
  </div>;
}

export function SettlementTrendChart({ points }) {
  if (!points.length) return <p className="sd-muted">No settlement data in this period.</p>;
  const values = points.map(p => Number(p.amount));
  const max = Math.max(1, ...values);
  const x = i => 52 + (points.length === 1 ? 0 : i / (points.length - 1) * 420);
  const y = value => 155 - value / max * 130;
  const line = values.map((value, i) => x(i) + "," + y(value)).join(" ");
  const area = "52,155 " + line + " " + x(points.length - 1) + ",155";
  const labelIndexes = new Set(Array.from({ length: Math.min(5, points.length) }, (_, i) => Math.round(i * (points.length - 1) / Math.max(1, Math.min(5, points.length) - 1))));
  return <div className="sd-trend">
    <svg viewBox="0 0 490 190" role="img" aria-label="Daily settled amount trend">
      {[0, .25, .5, .75, 1].map(n => <g key={n}><line x1="52" x2="472" y1={y(max * n)} y2={y(max * n)} stroke="#dfeae3" /><text x="45" y={y(max * n) + 4} textAnchor="end">{new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(max * n)}</text></g>)}
      <polygon points={area} fill="#d7f3e4" /><polyline points={line} fill="none" stroke="#00965f" strokeWidth="3" strokeLinejoin="round" />
      {points.map((p, i) => <g key={p.date}>{points.length <= 31 && <circle cx={x(i)} cy={y(values[i])} r="3" fill="#00965f"><title>{p.date + ": " + formatEtb(p.amount)}</title></circle>}
        {labelIndexes.has(i) && <text x={x(i)} y="178" textAnchor="middle">{p.date.slice(5)}</text>}</g>)}
    </svg>
    <details><summary>View daily amounts</summary><ul>{points.map(p => <li key={p.date}>{p.date} · {formatEtb(p.amount)}</li>)}</ul></details>
  </div>;
}
