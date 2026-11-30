// Student 3: reusable clearing receipt. Pass the `data` from GET /api/orders/:id/clearing-receipt.
//   const receipt = await clearingService.getClearingReceipt(orderId);
//   <ClearingReceipt receipt={receipt} />
import { formatETB } from "../utils/money";
import { formatDateTime } from "../utils/orderLifecycle";

export default function ClearingReceipt({ receipt, className = "" }) {
  if (!receipt) return null;
  const rows = [
    ["Order ID", receipt.orderId, true],
    ["Waybill code", receipt.waybillCode, true],
    ["Startup", receipt.startupBusinessName],
    ["Supplier", receipt.supplierCompanyName],
    ["Supplier account", receipt.supplierAccountMasked, true],
    ["Gross amount", formatETB(receipt.grossAmount)],
    ["Discount applied", formatETB(receipt.discountApplied)],
    ["Net amount cleared", formatETB(receipt.netAmountCleared)],
    ["Voucher ID", receipt.voucherId, true],
    ["Voucher status", receipt.voucherStatus, true],
    ["Order status", receipt.orderStatus, true],
    ["Escrow reference", receipt.clearingReference, true],
    ["Cleared at", formatDateTime(receipt.clearedAt)],
  ];
  return (
    <div className={`rounded border border-green-700 bg-green-50 p-4 ${className}`}>
      <h3 className="mb-3 text-base font-semibold text-green-900">NIB-Connect Clearing Receipt</h3>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        {rows.map(([label, value, mono]) => (
          <div key={label} className="contents">
            <dt className="text-gray-600">{label}</dt>
            <dd className={`break-all ${mono ? "font-mono" : ""} ${label === "Net amount cleared" ? "font-semibold" : ""}`}>
              {value || "—"}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
