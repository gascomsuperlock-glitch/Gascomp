"use client";
import { useId, type ReactNode } from "react";
import { LoaderCircle, Save } from "lucide-react";
import { uniqueProductMatch } from "../model/record-filter";
import { RESOLUTION_FIELD_LIMITS, RESOLUTION_TYPES } from "../model/types";
import type { ResolutionFieldErrors, ResolutionInput, ResolutionProductOption } from "../model/types";

export type ResolutionDraft = Record<keyof ResolutionInput, string>;
export const FIELD_ID_PREFIX = "resolution-field-";
export const emptyDraft = (): ResolutionDraft => ({ customerName: "", whatsapp: "", orderNumber: "", store: "", productName: "", sku: "", problem: "", resolution: "" });

const control = "mt-2 min-h-11 w-full min-w-0 rounded-xl border bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0035b9] disabled:opacity-60";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0035b9]";

type Props = {
  draft: ResolutionDraft;
  errors: ResolutionFieldErrors;
  products: ResolutionProductOption[];
  stores: string[];
  saving: boolean;
  disabled: boolean;
  submitLabel: string;
  onChange: (patch: Partial<ResolutionDraft>) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

export function ResolutionForm({ draft, errors, products, stores, saving, disabled, submitLabel, onChange, onSubmit, onCancel }: Props) {
  const listId = useId();
  const locked = saving || disabled;
  const props = (name: keyof ResolutionInput) => ({
    id: `${FIELD_ID_PREFIX}${name}`, name, disabled: locked,
    "aria-invalid": errors[name] ? true as const : undefined,
    "aria-describedby": errors[name] ? `${FIELD_ID_PREFIX}${name}-error` : undefined,
    className: `${control} ${errors[name] ? "border-red-500" : "border-slate-300"}`,
  });
  const field = (name: keyof ResolutionInput, label: string, children: ReactNode, wide = false) => (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={`${FIELD_ID_PREFIX}${name}`} className="block text-sm font-bold">{label}</label>
      {children}
      {errors[name] && <p id={`${FIELD_ID_PREFIX}${name}-error`} className="mt-1 text-xs text-red-700">{errors[name]}</p>}
    </div>
  );
  function changeProduct(key: "name" | "sku", value: string) {
    const match = uniqueProductMatch(products, key, value);
    // A catalog match fills the paired field, but never clears text the admin already typed.
    if (key === "name") onChange({ productName: value, ...(match?.sku ? { sku: match.sku } : {}) });
    else onChange({ sku: value, ...(match?.name ? { productName: match.name } : {}) });
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); onSubmit(); }} className="mt-5 grid gap-4 sm:grid-cols-2">
      {field("customerName", "Customer name", <input {...props("customerName")} type="text" autoComplete="off" value={draft.customerName} onChange={(event) => onChange({ customerName: event.target.value })} />)}
      {field("whatsapp", "WhatsApp number (optional)", <input {...props("whatsapp")} type="tel" inputMode="tel" autoComplete="off" maxLength={RESOLUTION_FIELD_LIMITS.whatsapp} value={draft.whatsapp} onChange={(event) => onChange({ whatsapp: event.target.value })} />)}
      {field("orderNumber", "order number/No.Resi/No Pesanan", <input {...props("orderNumber")} type="text" autoComplete="off" value={draft.orderNumber} onChange={(event) => onChange({ orderNumber: event.target.value })} />, true)}
      {field("store", "Store", <input {...props("store")} type="text" autoComplete="off" list={`${listId}-stores`} value={draft.store} onChange={(event) => onChange({ store: event.target.value })} />)}
      <datalist id={`${listId}-stores`}>{stores.map((store) => <option key={store} value={store} />)}</datalist>
      {field("resolution", "Resolution", <select {...props("resolution")} value={draft.resolution} onChange={(event) => onChange({ resolution: event.target.value })}><option value="">Choose a Resolution</option>{Object.entries(RESOLUTION_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>)}
      {field("productName", "Product", <input {...props("productName")} type="text" autoComplete="off" list={`${listId}-names`} value={draft.productName} onChange={(event) => changeProduct("name", event.target.value)} />)}
      {field("sku", "SKU (optional)", <input {...props("sku")} type="text" autoComplete="off" list={`${listId}-skus`} value={draft.sku} onChange={(event) => changeProduct("sku", event.target.value)} />)}
      <datalist id={`${listId}-names`}>{products.map((product) => <option key={product.id} value={product.name} />)}</datalist>
      <datalist id={`${listId}-skus`}>{products.filter((product) => product.sku).map((product) => <option key={product.id} value={product.sku}>{product.name}</option>)}</datalist>
      {field("problem", "Issue notes", <textarea {...props("problem")} rows={6} value={draft.problem} onChange={(event) => onChange({ problem: event.target.value })} />, true)}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button type="submit" disabled={locked} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0035b9] px-5 text-sm font-bold text-white hover:bg-[#002c98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0035b9] disabled:opacity-50">{saving ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Save aria-hidden="true" className="size-4" />}{saving ? "Saving…" : submitLabel}</button>
        <button type="button" disabled={saving} onClick={onCancel} className={button}>Cancel</button>
      </div>
    </form>
  );
}
