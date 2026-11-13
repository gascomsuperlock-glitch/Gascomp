import type { ResolutionProductOption, ResolutionRecord, ResolutionType } from "./types";

const fold = (value: string) => value.trim().toLowerCase();

export function filterResolutionRecords(records: ResolutionRecord[], query: string, type: "all" | ResolutionType): ResolutionRecord[] {
  const needle = fold(query);
  return records.filter((record) => (type === "all" || record.resolution === type)
    && (!needle || [record.id, record.customerName, record.whatsapp, record.orderNumber, record.productName, record.sku, record.store]
      .some((value) => value.toLowerCase().includes(needle))));
}

// Returns a product only when exactly one catalog entry matches the typed name or SKU.
export function uniqueProductMatch(products: ResolutionProductOption[], field: "name" | "sku", value: string): ResolutionProductOption | null {
  const needle = fold(value);
  if (!needle) return null;
  const matches = products.filter((product) => fold(product[field]) === needle);
  return matches.length === 1 ? matches[0] : null;
}
