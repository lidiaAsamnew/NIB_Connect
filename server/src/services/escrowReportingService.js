// EU MEAL reporting queries (blueprint section 4), Student 3 Week 5, for Student 5's dashboard.
//
// Named escrowReportingService.js (not reportingService.js) so it does not clash with
// Student 5's own reportingService.js when branches are merged. Field names and the
// startDate/endDate filters match Student 5's so both return the same shape.
//
// Every number comes from real database rows. Money is returned as "0.00" strings.
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../../generated/prisma/client";
import { AppError } from "../utils/errors.js";

const money = (v) => (v == null ? "0.00" : new Prisma.Decimal(v.toString()).toFixed(2));
const int = (v) => Number(v ?? 0); // COUNT/SUM of ints come back as BigInt

const ORDER_STATUSES = [
  "PLACED",
  "DISPATCHED_IN_TRANSIT",
  "DELIVERED_PENDING_HANDSHAKE",
  "VERIFIED_AND_CLEARED",
  "CANCELLED",
];

function parseDate(value, name, endOfDay) {
  if (value === undefined || value === "") return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new AppError(`Invalid ${name}. Use YYYY-MM-DD.`, 400);
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) d.setUTCHours(23, 59, 59, 999);
  return d;
}

/**
 * Builds the WHERE clause shared by all reports.
 * filters: { startDate?, endDate?, excludeCancelled? ("true") }
 */
function whereClause(filters = {}) {
  const start = parseDate(filters.startDate, "startDate", false);
  const end = parseDate(filters.endDate, "endDate", true);
  if (start && end && start > end) throw new AppError("startDate must be on or before endDate.", 400);

  const conditions = [];
  if (start) conditions.push(Prisma.sql`o.createdAt >= ${start}`);
  if (end) conditions.push(Prisma.sql`o.createdAt <= ${end}`);
  if (String(filters.excludeCancelled) === "true") conditions.push(Prisma.sql`o.status <> 'CANCELLED'`);
  return conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
}

/**
 * Blueprint "Weekly Allocation Stream & Active Escrow Allocation Summary", same SQL as the
 * blueprint (plus optional date / excludeCancelled filters).
 */
export async function getWeeklyAllocationStream(filters = {}) {
  const rows = await prisma.$queryRaw(Prisma.sql`
    SELECT
      DATE_FORMAT(o.createdAt, '%Y-%u') AS euReportingWeek,
      sp.sector AS marketSector,
      SUM(o.grossAmount) AS grossVoucherValueETB,
      SUM(o.discountApplied) AS socioEconomicSavingsETB,
      SUM(CASE WHEN o.status = 'VERIFIED_AND_CLEARED' THEN o.netAmountToPay ELSE 0 END) AS clearedETB
    FROM \`Order\` o
    JOIN StartupProfile sp ON o.startupId = sp.id
    ${whereClause(filters)}
    GROUP BY DATE_FORMAT(o.createdAt, '%Y-%u'), sp.sector
    ORDER BY euReportingWeek ASC, marketSector ASC
  `);
  return rows.map((r) => ({
    euReportingWeek: r.euReportingWeek,
    marketSector: r.marketSector,
    grossVoucherValueETB: money(r.grossVoucherValueETB),
    socioEconomicSavingsETB: money(r.socioEconomicSavingsETB),
    clearedETB: money(r.clearedETB),
  }));
}

// groupColumn is one of two fixed SQL fragments, never user input
async function groupedSummary(groupColumn, filters) {
  return prisma.$queryRaw(Prisma.sql`
    SELECT
      ${groupColumn} AS groupKey,
      COUNT(*) AS totalOrders,
      SUM(CASE WHEN o.status = 'VERIFIED_AND_CLEARED' THEN 1 ELSE 0 END) AS clearedOrders,
      SUM(CASE WHEN o.status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelledOrders,
      COUNT(DISTINCT o.startupId) AS startups,
      SUM(o.grossAmount) AS grossValue,
      SUM(o.discountApplied) AS savings,
      SUM(CASE WHEN o.status = 'VERIFIED_AND_CLEARED' THEN o.netAmountToPay ELSE 0 END) AS clearedETB
    FROM \`Order\` o
    JOIN StartupProfile sp ON o.startupId = sp.id
    ${whereClause(filters)}
    GROUP BY ${groupColumn}
    ORDER BY grossValue DESC
  `);
}

function formatGroup(key) {
  return (r) => ({
    [key]: r.groupKey,
    totalOrders: int(r.totalOrders),
    clearedOrders: int(r.clearedOrders),
    cancelledOrders: int(r.cancelledOrders),
    startups: int(r.startups),
    grossValue: money(r.grossValue),
    savings: money(r.savings),
    clearedETB: money(r.clearedETB),
  });
}

export async function getSectorSummary(filters = {}) {
  return (await groupedSummary(Prisma.sql`sp.sector`, filters)).map(formatGroup("sector"));
}

export async function getRegionSummary(filters = {}) {
  return (await groupedSummary(Prisma.sql`sp.region`, filters)).map(formatGroup("region"));
}

export async function getOrderStatusSummary(filters = {}) {
  const rows = await prisma.$queryRaw(Prisma.sql`
    SELECT o.status AS status, COUNT(*) AS orders,
           SUM(o.grossAmount) AS grossValue, SUM(o.netAmountToPay) AS netValue
    FROM \`Order\` o
    ${whereClause({ ...filters, excludeCancelled: "false" })}
    GROUP BY o.status
  `);
  // Every status appears, even with 0 orders, in lifecycle order
  return ORDER_STATUSES.map((status) => {
    const r = rows.find((x) => x.status === status);
    return {
      status,
      orders: int(r?.orders),
      grossValue: money(r?.grossValue),
      netValue: money(r?.netValue),
    };
  });
}
