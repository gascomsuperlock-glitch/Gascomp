import "server-only";
import { getAdminSession } from "@/features/auth/server/session";
import { parseResolutionInput } from "../model/input";
import { RESOLUTION_ID_PATTERN } from "../model/types";
import type { ResolutionFieldErrors, ResolutionRecord } from "../model/types";
import { dateRangeBounds, jakartaDate, resolutionCsv, resolutionExportFileName } from "../model/record-export";
import { ResolutionConflict, createResolutionRecord, deleteResolutionRecord, listResolutionRecords, listResolutionRecordsForRange, updateResolutionRecord } from "./record-store";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const unreadable = "The record details could not be read.";
const saveFailed = "The record could not be saved. Refresh the list before retrying.";
function error(message: string, status: number, details: { fieldErrors?: ResolutionFieldErrors; record?: ResolutionRecord } = {}) {
  return Response.json({ error: message, ...details }, { status, headers });
}
async function authorize(request?: Request): Promise<Response | null> {
  if (!(await getAdminSession())) return error("Your admin session has expired. Sign in again.", 401);
  if (request && !verifiedOrigin(request)) return error("This request could not be verified.", 403);
  return null;
}
function verifiedOrigin(request: Request): boolean {
  try {
    const origin = request.headers.get("origin") ?? "";
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.origin === origin && parsed.host === (request.headers.get("host") ?? new URL(request.url).host);
  } catch { return false; }
}
async function readBody(request: Request): Promise<{ body: Record<string, unknown> } | { response: Response }> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return { response: error("Send the record as JSON.", 415) };
  }
  if (!request.body) return { response: error(unreadable, 400) };
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Body timed out")), 10_000); });
    while (true) {
      const part = await Promise.race([reader.read(), deadline]);
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 32_768) {
        void reader.cancel().catch(() => {});
        return { response: error("The request is too large.", 413) };
      }
      chunks.push(part.value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString());
    if (!body || typeof body !== "object" || Array.isArray(body)) return { response: error(unreadable, 400) };
    return { body: body as Record<string, unknown> };
  } catch {
    void reader.cancel().catch(() => {});
    return { response: error(unreadable, 400) };
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}
export async function getResolutionRecords(): Promise<Response> {
  const denied = await authorize();
  if (denied) return denied;
  try { return Response.json({ records: await listResolutionRecords() }, { headers }); }
  catch { return error("Resolution records could not be loaded.", 503); }
}
export async function postResolutionRecord(request: Request): Promise<Response> {
  const denied = await authorize(request);
  if (denied) return denied;
  const result = await readBody(request);
  if ("response" in result) return result.response;
  const { body } = result;
  if (typeof body.id !== "string" || !RESOLUTION_ID_PATTERN.test(body.id)) return error(unreadable, 400);
  const parsed = parseResolutionInput(body);
  if (!parsed.ok) return error("Check the highlighted fields.", 400, { fieldErrors: parsed.fieldErrors });
  try {
    const { record, created } = await createResolutionRecord(body.id, parsed.input);
    return Response.json({ record }, { status: created ? 201 : 200, headers });
  } catch (cause) {
    if (cause instanceof ResolutionConflict) return error("This record ID was already used for different details. Start a new record.", 409);
    return error(saveFailed, 503);
  }
}
export async function patchResolutionRecord(request: Request, id: string): Promise<Response> {
  const denied = await authorize(request);
  if (denied) return denied;
  if (!RESOLUTION_ID_PATTERN.test(id)) return error("Record not found.", 404);
  const result = await readBody(request);
  if ("response" in result) return result.response;
  const { body } = result;
  if (typeof body.version !== "number" || !Number.isSafeInteger(body.version) || body.version < 1) return error(unreadable, 400);
  const parsed = parseResolutionInput(body);
  if (!parsed.ok) return error("Check the highlighted fields.", 400, { fieldErrors: parsed.fieldErrors });
  try {
    const updated = await updateResolutionRecord(id, body.version, parsed.input);
    if (updated.status === "missing") return error("Record not found.", 404);
    if (updated.status === "conflict") return error("This record was changed by someone else. Review the latest version before saving again.", 409, { record: updated.record });
    return Response.json({ record: updated.record }, { headers });
  } catch { return error(saveFailed, 503); }
}
export async function deleteResolutionRecordRoute(request: Request, id: string): Promise<Response> {
  const denied = await authorize(request);
  if (denied) return denied;
  if (!RESOLUTION_ID_PATTERN.test(id)) return error("Record not found.", 404);
  try {
    await deleteResolutionRecord(id);
    return new Response(null, { status: 204, headers });
  } catch { return error("The record could not be deleted. Please retry.", 503); }
}
export async function getResolutionExport(request: Request): Promise<Response> {
  const denied = await authorize();
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  let bounds;
  try {
    bounds = dateRangeBounds(start, end);
    if (end > jakartaDate()) throw new Error("Future dates are unavailable.");
  } catch {
    return error("Select valid dates, with the end on or after the start and no later than today.", 400);
  }
  try {
    const records = await listResolutionRecordsForRange(bounds);
    return new Response(resolutionCsv(records), { headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${resolutionExportFileName(start, end)}"`,
      "X-Record-Count": String(records.length),
    } });
  } catch { return error("The export could not be prepared. Please try again.", 503); }
}
