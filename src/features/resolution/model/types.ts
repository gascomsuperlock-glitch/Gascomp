// Owner-requested labels; they must stay identical to the matching warranty solution labels.
export const RESOLUTION_TYPES = {
  spare_part: "Kirim sparepart",
  missing_item: "Kirim Barang Kurang",
  wrong_item: "Kirim Barang Salah",
} as const;
export type ResolutionType = keyof typeof RESOLUTION_TYPES;
export function isResolutionType(value: unknown): value is ResolutionType {
  return typeof value === "string" && Object.hasOwn(RESOLUTION_TYPES, value);
}
export const RESOLUTION_ID_PATTERN = /^RES-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const RESOLUTION_FIELD_LIMITS = { customerName: 120, whatsapp: 30, orderNumber: 120, store: 160, productName: 180, sku: 80, problem: 3000 } as const;
export type ResolutionInput = {
  customerName: string; whatsapp: string; orderNumber: string; store: string;
  productName: string; sku: string; problem: string; resolution: ResolutionType;
};
export type ResolutionRecord = ResolutionInput & { id: string; version: number; createdAt: string; updatedAt: string };
export type ResolutionFieldErrors = Partial<Record<keyof ResolutionInput, string>>;
export type ResolutionProductOption = { id: string; name: string; sku: string };
