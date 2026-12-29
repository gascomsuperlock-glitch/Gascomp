import "server-only";
import { createHash } from "node:crypto";
import { decodeReference, type UploadReference } from "../part-policy";
import { readUpload, removeUpload } from "./part-store";

type Result = { status: number; body: { success?: boolean; error?: string; uploadsMissing?: boolean; [detail: string]: unknown } };
type Entry = { field: string; values: (FormDataEntryValue | UploadReference)[] };

const BUSY: Result = { status: 503, body: { error: "The service is busy. Please try again shortly with the same details." } };
const MAX_FILES = 6;
// A small request can name 50 MB of stored parts, so only a few per form are loaded at once. The
// others wait their turn, but not longer than the browser waits for an answer.
const MAX_ACTIVE = 4;
const MAX_WAITING = 100;
const MAX_WAIT = 45_000;
const ANSWER_KEPT = 10 * 60_000;

const queues = new Map<string, { active: number; waiting: (() => void)[] }>();
const inUse = new Set<string>();
const answers = new Map<string, Promise<Result>>();

async function takeTurn(formName: string) {
  let queue = queues.get(formName);
  if (!queue) queues.set(formName, queue = { active: 0, waiting: [] });
  const { waiting } = queue;
  const done = () => { const next = waiting.shift(); if (next) next(); else queue.active--; };
  if (queue.active < MAX_ACTIVE) { queue.active++; return done; }
  if (waiting.length >= MAX_WAITING) return null;
  return new Promise<typeof done | null>((resolve) => {
    const start = () => { clearTimeout(timer); resolve(() => done()); };
    const timer = setTimeout(() => { waiting.splice(waiting.indexOf(start), 1); resolve(null); }, MAX_WAIT);
    waiting.push(start);
  });
}

async function submitStoredFiles(formName: string, form: FormData, entries: Entry[], references: UploadReference[], submit: (form: FormData) => Promise<Result>): Promise<Result> {
  const ids = [...new Set(references.map(({ id }) => id))];
  if (ids.some((id) => inUse.has(id))) return BUSY;
  for (const id of ids) inUse.add(id);
  try {
    const done = await takeTurn(formName);
    if (!done) return BUSY;
    try {
      for (const { field, values } of entries) {
        form.delete(field);
        for (const value of values) {
          const file = typeof value === "string" || value instanceof File ? value : await readUpload(value);
          if (!file) return { status: 410, body: { error: "The uploaded files have expired. Your details are still here. Please try again.", uploadsMissing: true } };
          form.append(field, file);
        }
      }
      const result = await submit(form);
      // The evidence now has its own copy. Leftover parts are removed later as abandoned uploads.
      if (result.body.success) await Promise.all(references.map(removeUpload)).catch(() => console.error("Uploaded parts could not be removed after a submission."));
      return result;
    } finally { done(); }
  } finally { for (const id of ids) inUse.delete(id); }
}

// Puts uploaded parts back into the form as files and passes it to `submit`, which validates and
// stores them exactly like files that arrived with the form.
export async function submitUploadedFiles(formName: string, form: FormData, fields: string[], maxBytes: number, submit: (form: FormData) => Promise<Result>): Promise<Result> {
  const references: UploadReference[] = [];
  let entries: Entry[];
  try {
    entries = fields.map((field) => ({ field, values: form.getAll(field).map((value) => {
      const reference = decodeReference(value);
      if (reference) references.push(reference);
      return reference ?? value;
    }) }));
  } catch { return { status: 400, body: { error: "The submission could not be processed." } }; }
  if (!references.length) return submit(form);
  if (references.length > MAX_FILES || references.reduce((total, { size }) => total + size, 0) > maxBytes) {
    return { status: 413, body: { error: "The submission is too large. Check the evidence file sizes." } };
  }
  // The same form sent again, because its answer never arrived, gets the answer of the first one.
  // The upload IDs in it are known only to the browser that made them.
  const content = [...form.entries()].map(([name, value]) => [name, typeof value === "string" ? value : [value.name, value.type, value.size]]);
  const key = createHash("sha256").update(JSON.stringify([formName, content])).digest("hex");
  let answer = answers.get(key);
  if (!answer) {
    answer = submitStoredFiles(formName, form, entries, references, submit);
    answers.set(key, answer);
    const forget = () => { answers.delete(key); };
    answer.then(({ body }) => { if (body.success) setTimeout(forget, ANSWER_KEPT).unref?.(); else forget(); }, forget);
  }
  return answer;
}
