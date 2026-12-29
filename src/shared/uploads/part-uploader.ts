import { encodeReference, MAX_UPLOAD_BYTES, PART_BYTES, partCount } from "./part-policy";

type Progress = { phase: "uploading" | "processing"; percent: number };
type Answer = { error?: string; success?: boolean };
type PartOutcome = "sent" | "retry" | "unavailable";

export const UPLOAD_INTERRUPTED_ERROR = "The upload was interrupted before it finished. Your details and files are still here. Please try again; it continues where it stopped.";

const RETRY_DELAYS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
const STALLED_AFTER = 40_000;
// The browser reports a part as sent while a slow connection is still sending it.
const NO_ANSWER_AFTER = 90_000;

class PartsUnavailable extends Error {}

// Confirmed parts per selected file, so trying again continues instead of starting over.
const uploads = new Map<File, { id: string; sent: number }>();

function sendPart(id: string, index: number, part: Blob, onLoaded: (bytes: number) => void, signal?: AbortSignal) {
  return new Promise<PartOutcome>((resolve) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (outcome: PartOutcome, abort = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      resolve(outcome);
      if (abort) xhr.abort();
    };
    const cancel = () => finish("retry", true);
    const watch = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => finish("retry", true), ms); };
    signal?.addEventListener("abort", cancel, { once: true });
    xhr.open("POST", `/uploads/${id}/${index}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => { if (!settled) { watch(STALLED_AFTER); onLoaded(Math.min(event.loaded, part.size)); } };
    xhr.upload.onload = () => { if (!settled) watch(NO_ANSWER_AFTER); };
    xhr.onload = () => {
      const answer = xhr.response as { received?: unknown; error?: unknown; retry?: unknown } | null;
      if (xhr.status === 200 && answer?.received === part.size) finish("sent");
      // Only the app itself can say that parts are not accepted. A proxy error page is worth another try.
      else finish(typeof answer?.error === "string" && !answer.retry ? "unavailable" : "retry");
    };
    xhr.onerror = () => finish("retry");
    xhr.onabort = () => finish("retry");
    watch(STALLED_AFTER);
    try { xhr.send(part); } catch { finish("retry"); }
  });
}

function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => { clearTimeout(timer); signal?.removeEventListener("abort", done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

// Returns a copy of the form in which every file is replaced by a reference to its uploaded parts.
async function uploadFormFiles(data: FormData, onPercent: (percent: number) => void, signal?: AbortSignal) {
  const entries = [...data.entries()];
  const own = new Map<File, { id: string; sent: number }>();
  const files = new Set(entries.flatMap(([, value]) => value instanceof File && value.size > 0 && value.size <= MAX_UPLOAD_BYTES ? [value] : []));
  for (const file of uploads.keys()) if (!files.has(file)) uploads.delete(file);
  const total = [...files].reduce((sum, file) => sum + file.size, 0);
  let finished = 0;
  let shown = 0;
  const report = (bytes: number) => {
    shown = Math.max(shown, Math.min(100, Math.floor(bytes / total * 100)));
    onPercent(shown);
  };
  for (const file of files) {
    let upload = uploads.get(file);
    if (!upload) uploads.set(file, upload = { id: crypto.randomUUID(), sent: 0 });
    own.set(file, upload);
    for (let index = upload.sent; index < partCount(file.size); index++) {
      const start = index * PART_BYTES;
      const part = file.slice(start, start + PART_BYTES);
      for (let attempt = 0; ; attempt++) {
        if (signal?.aborted) throw new Error("Upload cancelled.");
        report(finished + start);
        const outcome = await sendPart(upload.id, index, part, (bytes) => report(finished + start + bytes), signal);
        if (outcome === "sent") break;
        if (outcome === "unavailable") throw new PartsUnavailable();
        if (attempt === RETRY_DELAYS.length) throw new Error("Upload interrupted.");
        await pause(RETRY_DELAYS[attempt], signal);
      }
      upload.sent = index + 1;
    }
    finished += file.size;
    report(finished);
  }
  const copy = new FormData();
  for (const [name, value] of entries) {
    const upload = value instanceof File ? own.get(value) : undefined;
    if (upload && value instanceof File) copy.append(name, encodeReference({ id: upload.id, name: value.name, type: value.type, size: value.size }));
    else copy.append(name, value);
  }
  return copy;
}

// Uploads the files first, then submits the small form with `send`. Uses `send` with the complete
// form when the server does not accept parts, so its answer is always the one shown.
export async function submitInParts<R extends Answer>(data: FormData, onProgress: (value: Progress) => void, send: (data: FormData, onProgress: (value: Progress) => void) => Promise<R>, signal?: AbortSignal): Promise<R | Answer> {
  for (let attempt = 0; ; attempt++) {
    let form: FormData;
    try { form = await uploadFormFiles(data, (percent) => onProgress({ phase: "uploading", percent }), signal); }
    catch (error) {
      if (error instanceof PartsUnavailable && !signal?.aborted) return send(data, onProgress);
      return { error: UPLOAD_INTERRUPTED_ERROR };
    }
    const result = await send(form, () => onProgress({ phase: "processing", percent: 100 }));
    const missing = (result as { uploadsMissing?: boolean }).uploadsMissing === true;
    if (result.success || missing) for (const value of data.values()) if (value instanceof File) uploads.delete(value);
    // The server removes unfinished uploads after a while. Send the files once more without asking.
    if (!missing || attempt > 0) return result;
  }
}
