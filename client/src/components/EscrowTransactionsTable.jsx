// Student 3: reusable escrow transaction table.
// Pass rows from GET /api/escrow/transactions (or /:orderId). The server already filters
// by role (supplier: own CREDITs, startup: own DEBITs), so this just displays them.
import { formatETB } from "../utils/money";
import { formatDateTime } from "../utils/orderLifecycle";

export default function EscrowTransactionsTable({ transactions, emptyText = "No escrow transactions yet.", className = "" }) {
  if (!transactions || transactions.length === 0) {
    return <p className={`text-sm text-gray-600 ${className}`}>{emptyText}</p>;
  }
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-300 text-gray-600">
          <tr>
            <th className="py-1 pr-3">Date</th>
            <th className="py-1 pr-3">Direction</th>
            <th className="py-1 pr-3 text-right">Amount</th>
            <th className="py-1 pr-3">Reference</th>
            <th className="py-1 pr-3">Order</th>
            <th className="py-1">Description</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((t) => (
            <tr key={t.id} className="border-b border-gray-100 align-top">
              <td className="py-1 pr-3 whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
              <td className="py-1 pr-3">
                <span
                  className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                    t.direction === "CREDIT" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {t.direction}
                </span>
              </td>
              <td className="py-1 pr-3 text-right whitespace-nowrap">{formatETB(t.amount)}</td>
              <td className="py-1 pr-3 font-mono text-xs break-all">{t.reference}</td>
              <td className="py-1 pr-3 font-mono text-xs" title={t.orderId}>{t.orderId.slice(0, 8)}…</td>
              <td className="py-1">{t.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
