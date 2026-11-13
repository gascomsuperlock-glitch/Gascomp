import { RESOLUTION_FIELD_LIMITS, RESOLUTION_ID_PATTERN, isResolutionType } from "./types";
import type { ResolutionFieldErrors, ResolutionInput, ResolutionRecord } from "./types";

const TEXT_FIELDS = ["customerName", "whatsapp", "orderNumber", "store", "productName", "sku", "problem"] as const;

const text = (value: unknown) => (typeof value === "string" ? value : "");
// Single-line fields collapse whitespace and control characters into one space.
const line = (value: unknown) => text(value).replace(/[\s\p{Cc}]+/gu, " ").trim();
// Postgres char_length counts code points, so the limits do too.
const length = (value: string) => Array.from(value).length;

export function parseResolutionInput(value: unknown):
  { ok: true; input: ResolutionInput } | { ok: false; fieldErrors: ResolutionFieldErrors } {
  const source = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const digits = text(source.whatsapp).replace(/[\s()+.-]/g, "");
  const fields = {
    customerName: line(source.customerName),
    whatsapp: digits.startsWith("0") ? `62${digits.slice(1)}` : digits,
    orderNumber: line(source.orderNumber),
    store: line(source.store),
    productName: line(source.productName),
    sku: line(source.sku),
    // Multi-line notes keep line breaks and tabs only.
    problem: text(source.problem).replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "").trim(),
  };
  const fieldErrors: ResolutionFieldErrors = {};
  const within = (field: "customerName" | "orderNumber" | "store" | "productName" | "sku" | "problem", minimum: number) => {
    const size = length(fields[field]);
    return size >= minimum && size <= RESOLUTION_FIELD_LIMITS[field];
  };
  if (!within("customerName", 2)) fieldErrors.customerName = "Enter a customer name of 2 to 120 characters.";
  if (fields.whatsapp && !/^\d{8,15}$/.test(fields.whatsapp)) fieldErrors.whatsapp = "Enter a valid WhatsApp number with its country code, or leave it blank.";
  if (!within("orderNumber", 1)) fieldErrors.orderNumber = "Enter an order, tracking, or receipt number of up to 120 characters.";
  if (!within("store", 1)) fieldErrors.store = "Enter the store name in up to 160 characters.";
  if (!within("productName", 1)) fieldErrors.productName = "Enter the product name in up to 180 characters.";
  if (!within("sku", 0)) fieldErrors.sku = "Enter an SKU of up to 80 characters, or leave it blank.";
  if (!within("problem", 1)) fieldErrors.problem = "Describe the issue in up to 3,000 characters.";
  const resolution = source.resolution;
  if (!isResolutionType(resolution)) fieldErrors.resolution = "Choose one of the three Resolution types.";
  if (!isResolutionType(resolution) || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, input: { ...fields, resolution } };
}

export function sameResolutionInput(a: ResolutionInput, b: ResolutionInput): boolean {
  return a.resolution === b.resolution && TEXT_FIELDS.every((field) => a[field] === b[field]);
}

export function isResolutionRecord(value: unknown): value is ResolutionRecord {
  if (value === null || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const timestamp = (field: unknown) => typeof field === "string" && !Number.isNaN(Date.parse(field));
  return typeof record.id === "string" && RESOLUTION_ID_PATTERN.test(record.id)
    && Number.isSafeInteger(record.version) && (record.version as number) >= 1
    && timestamp(record.createdAt) && timestamp(record.updatedAt)
    && TEXT_FIELDS.every((field) => typeof record[field] === "string")
    && isResolutionType(record.resolution);
}
