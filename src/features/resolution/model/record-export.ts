import { RESOLUTION_TYPES } from "./types";
import type { ResolutionRecord } from "./types";

export function dateRangeBounds(startDate: string, endDate: string): { start: string; end: string } {
  for (const value of [startDate, endDate]) {
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) throw new Error("Select valid start and end dates.");
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Select valid start and end dates.");
  }
  if (startDate > endDate) throw new Error("End date must be on or after start date.");
  return {
    start: new Date(`${startDate}T00:00:00+07:00`).toISOString(),
    end: new Date(Date.parse(`${endDate}T00:00:00+07:00`) + 86_400_000).toISOString(),
  };
}

export function jakartaDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function resolutionExportFileName(startDate: string, endDate: string): string {
  return `resolution-records-${startDate}-to-${endDate}.csv`;
}

export function availableRecordDates(records: Pick<ResolutionRecord, "createdAt">[]): { start: string; end: string } | null {
  const dates = records.map(record => jakartaDate(new Date(record.createdAt))).sort();
  return dates.length ? { start: dates[0], end: jakartaDate() } : null;
}

export const RESOLUTION_CSV_HEADERS: readonly string[] = [
  "Date", "Name", "Phone", "Order / Tracking number", "Issue", "Product", "Resolution",
  "Record ID", "SKU", "Store", "Created at (Jakarta)", "Updated at (Jakarta)",
];

function cell(value: string): string {
  // Neutralize formulas even when whitespace or control characters precede them.
  const text = /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? "'" + value : value;
  return `"${text.replaceAll('"', '""')}"`;
}

export function resolutionCsv(records: ResolutionRecord[]): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "short" });
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "medium" });
  const recordRows = records.map(record => [
    date.format(new Date(record.createdAt)), record.customerName, record.whatsapp,
    record.orderNumber, record.problem, record.productName, RESOLUTION_TYPES[record.resolution],
    record.id, record.sku, record.store, time.format(new Date(record.createdAt)), time.format(new Date(record.updatedAt)),
  ]);
  return "\uFEFF" + [RESOLUTION_CSV_HEADERS, ...recordRows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
