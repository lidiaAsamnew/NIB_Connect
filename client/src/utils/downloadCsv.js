// Turns an array of objects into a CSV file download (browser only).
//   downloadCsv("weekly-allocation-stream.csv", rows, [["euReportingWeek", "EU_Reporting_Week"], ...])
export function downloadCsv(filename, rows, columns) {
  const escape = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map(([, label]) => escape(label)).join(",");
  const body = rows.map((r) => columns.map(([key]) => escape(r[key])).join(",")).join("\n");
  const blob = new Blob([`${header}\n${body}\n`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
