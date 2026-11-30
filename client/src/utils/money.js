// "9000.00" -> "ETB 9,000.00". Amounts arrive from the API as strings to avoid float errors.
export function formatETB(value) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return `ETB ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
