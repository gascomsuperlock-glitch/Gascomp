"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { isResolutionRecord, parseResolutionInput, sameResolutionInput } from "../model/input";
import { filterResolutionRecords } from "../model/record-filter";
import { RESOLUTION_TYPES } from "../model/types";
import type { ResolutionFieldErrors, ResolutionInput, ResolutionProductOption, ResolutionRecord, ResolutionType } from "../model/types";
import { ResolutionExport } from "./resolution-export";
import { FIELD_ID_PREFIX, ResolutionForm, emptyDraft } from "./resolution-form";
import type { ResolutionDraft } from "./resolution-form";

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0035b9]";
const input = "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0035b9]";
const FIELD_ORDER: Array<keyof ResolutionInput> = ["customerName", "whatsapp", "orderNumber", "store", "resolution", "productName", "sku", "problem"];
const FIELD_LABELS: Record<keyof ResolutionInput, string> = { customerName: "Customer name", whatsapp: "WhatsApp number", orderNumber: "order number/No.Resi/No Pesanan", store: "Store", resolution: "Resolution", productName: "Product", sku: "SKU", problem: "Issue notes" };
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const date = (value: string) => dateFormat.format(new Date(value));
const draftFrom = (record: ResolutionRecord): ResolutionDraft => ({ customerName: record.customerName, whatsapp: record.whatsapp, orderNumber: record.orderNumber, store: record.store, productName: record.productName, sku: record.sku, problem: record.problem, resolution: record.resolution });
const newId = () => `RES-${crypto.randomUUID().toLowerCase()}`;

type ErrorBody = { error?: unknown; fieldErrors?: unknown; record?: unknown };
const readBody = async (response: Response) => await response.json().catch(() => null) as (ErrorBody & { record?: unknown; records?: unknown }) | null;
const messageOf = (body: ErrorBody | null, fallback: string) => typeof body?.error === "string" && body.error ? body.error : fallback;
function fieldErrorsOf(value: unknown): ResolutionFieldErrors {
  if (!value || typeof value !== "object") return {};
  const result: ResolutionFieldErrors = {};
  for (const key of FIELD_ORDER) {
    const message = (value as Record<string, unknown>)[key];
    if (typeof message === "string" && message) result[key] = message;
  }
  return result;
}

// Saved values that differ from the draft, shown so a conflict can be reviewed before overwriting.
function conflictChanges(latest: ResolutionRecord, draft: ResolutionDraft): Array<[string, string]> {
  return FIELD_ORDER.filter((key) => latest[key] !== draft[key])
    .map((key) => [FIELD_LABELS[key], key === "resolution" ? RESOLUTION_TYPES[latest.resolution] : latest[key]]);
}

type Mode = "view" | "new" | "edit";

export function ResolutionWorkspace({ products }: { products: ResolutionProductOption[] }) {
  const [records, setRecords] = useState<ResolutionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | ResolutionType>("all");
  const [selectedId, setSelectedId] = useState("");
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState<ResolutionDraft>(emptyDraft);
  const [baseline, setBaseline] = useState<ResolutionDraft>(emptyDraft);
  const [draftId, setDraftId] = useState("");
  // The record and version an edit started from. Kept apart from the list so Refresh or an expired session cannot rebase a stale draft.
  const [editTarget, setEditTarget] = useState<{ id: string; version: number } | null>(null);
  const [conflict, setConflict] = useState<ResolutionRecord | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ResolutionFieldErrors>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [feedback, setFeedback] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const selected = records.find((record) => record.id === selectedId);
  const editing = mode !== "view";
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(baseline);
  const visible = filterResolutionRecords(records, query, type);
  const stores = [...new Set(records.map((record) => record.store))].sort((a, b) => a.localeCompare(b));
  const showPanel = editing || Boolean(selected);

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    async function load() {
      try {
        const response = await fetch("/admin/resolution/records", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
        if (response.status === 401) { setExpired(true); setRecords([]); throw new Error("Your admin session has expired. Sign in again to view records."); }
        if (!response.ok) throw new Error("Resolution records could not be loaded. Check the service configuration and retry.");
        const result = await readBody(response);
        if (!Array.isArray(result?.records) || !result.records.every(isResolutionRecord)) throw new Error("The service returned an invalid record list. Please refresh.");
        if (!mounted) return;
        setRecords(result.records);
        setExpired(false);
        setError("");
      } catch (cause) {
        if (mounted) setError(controller.signal.aborted ? "Loading records timed out. Please retry." : cause instanceof Error ? cause.message : "Records could not be loaded. Please retry.");
      } finally {
        window.clearTimeout(timeout);
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => { mounted = false; window.clearTimeout(timeout); controller.abort(); };
  }, [revision]);

  function confirmLeave() { return !dirty || window.confirm("You have unsaved changes. Discard them?"); }
  function focusHeading() { requestAnimationFrame(() => heading.current?.focus()); }
  function resetDraft(next: ResolutionDraft) { setDraft(next); setBaseline(next); setFieldErrors({}); setConflict(null); }
  function refresh() { setLoading(true); setError(""); setFeedback(""); setRevision((current) => current + 1); }
  function sessionExpired(message: string) { setExpired(true); setRecords([]); setError(message); }

  function startNew() {
    if (savingRef.current || !confirmLeave()) return;
    resetDraft(emptyDraft()); setDraftId(newId()); setSelectedId(""); setMode("new"); setFeedback(""); setError("");
    focusHeading();
  }
  function selectRecord(id: string) {
    if (savingRef.current || id === selectedId && mode === "view" || !confirmLeave()) return;
    setSelectedId(id); setMode("view"); resetDraft(emptyDraft()); setFeedback("");
    focusHeading();
  }
  function startEdit() {
    if (!selected || savingRef.current) return;
    resetDraft(draftFrom(selected)); setEditTarget({ id: selected.id, version: selected.version }); setMode("edit"); setFeedback("");
    focusHeading();
  }
  function closePanel() {
    if (savingRef.current || !confirmLeave()) return;
    setSelectedId(""); setMode("view"); resetDraft(emptyDraft());
    requestAnimationFrame(() => search.current?.focus());
  }
  function cancelEdit() {
    if (savingRef.current || !confirmLeave()) return;
    const backToList = mode === "new" || !selected;
    resetDraft(emptyDraft());
    if (mode === "new") setSelectedId("");
    setMode("view");
    if (backToList) requestAnimationFrame(() => search.current?.focus());
    else focusHeading();
  }
  function changeDraft(patch: Partial<ResolutionDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch) as Array<keyof ResolutionInput>) delete next[key];
      return next;
    });
  }
  function focusFirstInvalid(errors: ResolutionFieldErrors) {
    const first = FIELD_ORDER.find((key) => errors[key]);
    if (first) requestAnimationFrame(() => document.getElementById(`${FIELD_ID_PREFIX}${first}`)?.focus());
  }

  // overwriteVersion is set only when the admin explicitly chooses to replace a newer saved version.
  async function save(overwriteVersion?: number) {
    if (savingRef.current || expired) return;
    const parsed = parseResolutionInput(draft);
    if (!parsed.ok) { setFieldErrors(parsed.fieldErrors); setError(""); setFeedback(""); focusFirstInvalid(parsed.fieldErrors); return; }
    const creating = mode === "new";
    const target = creating ? null : editTarget;
    if (!creating && !target) { setError("This record is no longer open for editing. Copy your changes, then reopen the record."); return; }
    const version = overwriteVersion ?? target?.version;
    const current = target ? records.find((record) => record.id === target.id) : undefined;
    if (current && current.version === version && sameResolutionInput(parsed.input, current)) { setMode("view"); resetDraft(emptyDraft()); setFeedback("No changes to save."); focusHeading(); return; }
    savingRef.current = true; setSaving(true); setError(""); setFeedback(""); setFieldErrors({});
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(target ? `/admin/resolution/records/${encodeURIComponent(target.id)}` : "/admin/resolution/records", {
        method: target ? "PATCH" : "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target ? { version, ...parsed.input } : { id: draftId, ...parsed.input }),
      });
      const body = await readBody(response);
      if (response.status === 401) { sessionExpired("Your admin session has expired. Sign in again to save. Your draft is kept on this page."); return; }
      if (response.status === 400) {
        const errors = fieldErrorsOf(body?.fieldErrors);
        setFieldErrors(errors); focusFirstInvalid(errors);
        setError(messageOf(body, "Check the highlighted fields."));
        return;
      }
      if (response.status === 409) {
        // A create conflict means an earlier attempt already stored this draft ID, so the ID is kept to avoid a duplicate record.
        if (!target) { setError("An earlier attempt already saved this draft with different details. Refresh the list to review that record, then edit it or start a new record."); return; }
        if (isResolutionRecord(body?.record)) { const latest = body.record; setRecords((list) => list.map((record) => record.id === latest.id ? latest : record)); setConflict(latest); }
        setError(messageOf(body, "This record was changed by someone else. Review the latest version before saving again."));
        return;
      }
      if (response.status === 404) {
        setRecords((list) => list.filter((record) => record.id !== target?.id));
        setError(messageOf(body, "Record not found."));
        return;
      }
      const saved = body?.record;
      if (!response.ok || !isResolutionRecord(saved) || saved.id !== (target ? target.id : draftId)) {
        throw new Error(messageOf(body, "The record could not be saved. Refresh the list before retrying."));
      }
      setRecords((list) => target && list.some((record) => record.id === saved.id)
        ? list.map((record) => record.id === saved.id ? saved : record)
        : [saved, ...list.filter((record) => record.id !== saved.id)]);
      setSelectedId(saved.id); setMode("view"); resetDraft(emptyDraft()); setFeedback("Record saved.");
      focusHeading();
    } catch (cause) {
      setError(controller.signal.aborted ? "Saving timed out. Refresh the list to check whether the record was saved before retrying." : cause instanceof Error ? cause.message : "The record could not be saved. Refresh the list before retrying.");
    } finally { window.clearTimeout(timeout); savingRef.current = false; setSaving(false); }
  }

  async function remove() {
    if (!selected || savingRef.current || loading || expired) return;
    if (!window.confirm(`Permanently delete the record for ${selected.customerName} (order ${selected.orderNumber})? This cannot be undone.`)) return;
    savingRef.current = true; setSaving(true); setError(""); setFeedback("");
    try {
      const response = await fetch(`/admin/resolution/records/${encodeURIComponent(selected.id)}`, { method: "DELETE", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (response.status === 401) { sessionExpired("Your admin session has expired. Sign in again before deleting records."); return; }
      if (response.status !== 204) throw new Error(messageOf(await readBody(response), "The record could not be deleted. Please retry."));
      setRecords((list) => list.filter((record) => record.id !== selected.id));
      setSelectedId(""); setMode("view");
      setFeedback(`Record for ${selected.customerName} has been deleted.`);
      requestAnimationFrame(() => search.current?.focus());
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "TimeoutError" ? "Deletion timed out. Refresh to check the record or retry." : cause instanceof Error ? cause.message : "The record could not be deleted. Please retry.");
    } finally { savingRef.current = false; setSaving(false); }
  }

  return (
    <section className="space-y-5" aria-label="Resolution records">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-widest text-[#0035b9]">Resolution</p><h2 className="mt-1 text-2xl font-extrabold">Resolution records</h2><p className="mt-2 max-w-xl text-sm text-slate-600">Log parts, missing items, and wrong items sent to customers. Only admins can see and edit these records.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0035b9] px-4 text-sm font-bold text-white hover:bg-[#002c98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0035b9] disabled:opacity-50" disabled={saving || expired} onClick={startNew}><Plus aria-hidden="true" className="size-4" />New record</button>
          <button type="button" className={button} disabled={loading || saving} onClick={refresh}><RefreshCw aria-hidden="true" className="size-4" />Refresh</button>
        </div>
      </div>
      <ResolutionExport records={records} onSessionExpired={() => sessionExpired("Your admin session has expired. Sign in again to export records.")} />
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}{expired && <Link href="/admin/login" target={dirty ? "_blank" : undefined} className="ml-2 font-bold underline">Sign in</Link>}{!expired && !loading && records.length === 0 && !editing && <button type="button" onClick={refresh} className="ml-2 font-bold underline">Retry</button>}</div>}
      {feedback && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{feedback}</p>}
      {loading && <p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Loading records…</p>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.4fr)]">
        <div className={`${showPanel ? "hidden xl:block" : ""} min-w-0 rounded-2xl border border-slate-200 bg-white p-4`}>
          <label className="block text-sm font-bold" htmlFor="resolution-search">Search records</label>
          <div className="relative mt-2"><Search aria-hidden="true" className="absolute left-3 top-3.5 size-4 text-slate-400" /><input ref={search} id="resolution-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, order, product, SKU or store" className={`${input} pl-9`} /></div>
          <label className="mt-4 block text-sm font-bold" htmlFor="resolution-type-filter">Resolution type</label>
          <select id="resolution-type-filter" value={type} onChange={(event) => setType(event.target.value as typeof type)} className={`${input} mt-2`}><option value="all">All types</option>{Object.entries(RESOLUTION_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <p className="my-4 text-xs text-slate-500">{visible.length} records · newest first</p>
          <div className="max-h-[65vh] space-y-2 overflow-y-auto">
            {visible.map((record) => <button type="button" key={record.id} disabled={saving} aria-pressed={selectedId === record.id && mode === "view"} onClick={() => selectRecord(record.id)} className={`w-full rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-[#0035b9] disabled:opacity-50 ${selectedId === record.id ? "border-blue-600 bg-blue-50/50" : "border-slate-200 hover:bg-slate-50"}`}><span className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words text-sm font-bold">{record.customerName}</span><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-bold text-blue-800">{RESOLUTION_TYPES[record.resolution]}</span></span><span className="mt-1 block break-all text-xs text-slate-600">Order: {record.orderNumber}</span><span className="mt-1 block break-words text-xs text-slate-600">{record.productName}</span><span className="mt-2 block text-xs text-slate-500">{date(record.createdAt)} WIB</span></button>)}
            {!loading && !expired && !visible.length && (!error || records.length > 0) && <p className="py-8 text-center text-sm text-slate-500">{records.length ? "No records match your search or type filter." : "No Resolution records yet."}</p>}
          </div>
        </div>
        {showPanel ? <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <button type="button" disabled={saving} className={`${button} mb-4 xl:hidden`} onClick={closePanel}><ArrowLeft aria-hidden="true" className="size-4" />Back to records</button>
          {editing ? <>
            <h3 ref={heading} tabIndex={-1} className="break-words text-xl font-extrabold focus:outline-none">{mode === "new" ? "New Resolution record" : `Edit record for ${selected?.customerName ?? (baseline.customerName || "this customer")}`}</h3>
            {mode === "edit" && selected && <p className="mt-1 break-words text-xs text-slate-500">{selected.id} · Created {date(selected.createdAt)} WIB</p>}
            {mode === "edit" && conflict && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-bold">Latest saved version</p>
              {conflictChanges(conflict, draft).length
                ? <dl className="mt-2 space-y-1">{conflictChanges(conflict, draft).map(([label, value]) => <div key={label}><dt className="inline font-bold">{label}: </dt><dd className="inline whitespace-pre-wrap break-words">{value || "(empty)"}</dd></div>)}</dl>
                : <p className="mt-2">The latest saved version matches your draft.</p>}
              <button type="button" disabled={saving || loading || expired} onClick={() => void save(conflict.version)} className={`${button} mt-3`}>Overwrite with my changes</button>
            </div>}
            <ResolutionForm draft={draft} errors={fieldErrors} products={products} stores={stores} saving={saving} disabled={loading || expired} submitLabel={mode === "new" ? "Save record" : "Save changes"} onChange={changeDraft} onSubmit={() => void save()} onCancel={cancelEdit} />
          </> : selected && <>
            <p className="break-all text-xs font-bold text-[#0035b9]">{selected.id}</p>
            <h3 ref={heading} tabIndex={-1} className="mt-2 break-words text-xl font-extrabold focus:outline-none">{selected.customerName}</h3>
            <p className="mt-1 text-xs text-slate-500">Created {date(selected.createdAt)} WIB{selected.updatedAt !== selected.createdAt && ` · Updated ${date(selected.updatedAt)} WIB`}</p>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="font-bold text-slate-500">Resolution</dt><dd className="mt-1">{RESOLUTION_TYPES[selected.resolution]}</dd></div>
              <div><dt className="font-bold text-slate-500">WhatsApp</dt><dd className="mt-1 break-all">{selected.whatsapp || "Not provided"}</dd></div>
              <div><dt className="font-bold text-slate-500">order number/No.Resi/No Pesanan</dt><dd className="mt-1 break-all">{selected.orderNumber}</dd></div>
              <div><dt className="font-bold text-slate-500">Store</dt><dd className="mt-1 break-words">{selected.store}</dd></div>
              <div><dt className="font-bold text-slate-500">Product</dt><dd className="mt-1 break-words">{selected.productName}</dd></div>
              <div><dt className="font-bold text-slate-500">SKU</dt><dd className="mt-1 break-all">{selected.sku || "Not provided"}</dd></div>
              <div className="sm:col-span-2"><dt className="font-bold text-slate-500">Issue notes</dt><dd className="mt-2 whitespace-pre-wrap break-words leading-6">{selected.problem}</dd></div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
              <button type="button" disabled={saving || loading || expired} onClick={startEdit} className={button}><Pencil aria-hidden="true" className="size-4" />Edit record</button>
              <button type="button" disabled={saving || loading || expired} onClick={() => void remove()} className={`${button} text-red-700`}><Trash2 aria-hidden="true" className="size-4" />Delete record</button>
            </div>
            <p className="mt-2 text-xs text-slate-500" role="status">{saving ? "Working…" : "Deleting permanently removes this record. Confirmation is required."}</p>
          </>}
        </article> : <div className="hidden rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500 xl:block">Select a record to review it, or choose New record.</div>}
      </div>
    </section>
  );
}
