import "server-only";
import { randomUUID } from "node:crypto";
import { fromSqlTime, mysqlRun, mysqlTransaction, toSqlTime, type MysqlRunner } from "@/shared/integrations/mysql/server";
import type { GeneratedResponse } from "../model/generated-response";
import type { ChatState, KnowledgeEntry, KnowledgeSnapshot } from "../model/types";

// The support assistant's queue. Every command locks the single runtime row, so claims, answers, expiry and
// pauses happen one after another. The answers keep the shape that the web app and the worker already use.
type Payload = Record<string, unknown>;
type Job = { id: string; sessionId: string; language: string; text: string; sku: string | null; version: string | null; expiresAt: number; ambiguous: boolean; userMessage: number | null };
type Runtime = { paused: boolean; knowledgeReady: boolean; version: string | null; templates: KnowledgeEntry[]; workerReady: boolean; workerVersion: string | null; heartbeatAt: string | null };

const JOB_LIFETIME_MS = 60_000;
const HEARTBEAT_VALID_MS = 30_000;
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60_000;
const CLEANUP_EVERY_MS = 15 * 60_000;
const MAX_WAITING = 100;
const MAX_WAIT_MS = 10_000;
const JOB_COLUMNS = "id, session_id, language, body, sku, knowledge_version, expires_at, context_ambiguous, user_message";
const at = (offset = 0) => toSqlTime(new Date(Date.now() + offset).toISOString());
// MariaDB can label a validated text column as JSON, which the driver then parses itself.
const parse = <T>(value: unknown) => (typeof value === "string" ? JSON.parse(value) : value) as T;
const normalSku = (value: string) => value.trim().toLowerCase();
const isTemplate = ({ kind }: KnowledgeEntry) => kind === "greeting" || kind === "clarification" || kind === "handoff";

// Chat windows poll often. One command at a time leaves the other database connections to the rest of the site.
let previous: Promise<unknown> = Promise.resolve();
let waiting = 0;
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (waiting >= MAX_WAITING) throw new Error("The assistant queue is full.");
  waiting++;
  const queuedAt = Date.now();
  // After an outage, commands whose browser has given up must not hold back new ones.
  const current = previous.then(() => { if (Date.now() - queuedAt > MAX_WAIT_MS) throw new Error("The assistant was busy for too long."); return work(); });
  previous = current.catch(() => {});
  try { return await current; } finally { waiting--; }
}

let loadedKnowledge: KnowledgeSnapshot | null = null;
async function knowledge(db: MysqlRunner, version: string | null): Promise<KnowledgeEntry[]> {
  if (!version) return [];
  if (loadedKnowledge?.version !== version) {
    const [row] = await db.rows("SELECT snapshot FROM ai_assistance_runtime WHERE singleton = 1");
    loadedKnowledge = parse<KnowledgeSnapshot>(row.snapshot);
  }
  return loadedKnowledge.entries;
}

async function lockRuntime(db: MysqlRunner): Promise<Runtime> {
  const [row] = await db.rows("SELECT paused, knowledge_ready, snapshot_version, templates, worker_ready, worker_version, heartbeat_at FROM ai_assistance_runtime WHERE singleton = 1 FOR UPDATE");
  if (!row) throw new Error("The assistant state is missing.");
  return {
    paused: Number(row.paused) === 1, knowledgeReady: Number(row.knowledge_ready) === 1, version: row.snapshot_version ?? null, templates: parse<KnowledgeEntry[]>(row.templates),
    workerReady: Number(row.worker_ready) === 1, workerVersion: row.worker_version ?? null, heartbeatAt: row.heartbeat_at ? fromSqlTime(row.heartbeat_at) : null,
  };
}

async function applyChange(db: MysqlRunner, runtime: Runtime, action: string, payload: Payload) {
  if (action === "knowledge" && payload.ready === true) {
    const snapshot = payload.snapshot as KnowledgeSnapshot;
    Object.assign(runtime, { version: snapshot.version, knowledgeReady: true, templates: snapshot.entries.filter(isTemplate) });
    await db.write("UPDATE ai_assistance_runtime SET snapshot = ?, snapshot_version = ?, templates = ?, knowledge_ready = 1 WHERE singleton = 1", [JSON.stringify(snapshot), snapshot.version, JSON.stringify(runtime.templates)]);
  } else if (action === "knowledge") {
    Object.assign(runtime, { version: null, knowledgeReady: false, workerReady: false, templates: runtime.templates.filter(({ kind }) => kind === "handoff") });
    await db.write("UPDATE ai_assistance_runtime SET snapshot = NULL, snapshot_version = NULL, templates = ?, knowledge_ready = 0, worker_ready = 0 WHERE singleton = 1", [JSON.stringify(runtime.templates)]);
  } else if (action === "heartbeat") {
    Object.assign(runtime, { workerReady: payload.ready === true, workerVersion: payload.knowledgeVersion ?? null, heartbeatAt: new Date().toISOString() });
    await db.write("UPDATE ai_assistance_runtime SET worker_ready = ?, worker_version = ?, heartbeat_at = ? WHERE singleton = 1", [runtime.workerReady ? 1 : 0, runtime.workerVersion, toSqlTime(runtime.heartbeatAt!)]);
  } else if (action === "pause") {
    runtime.paused = payload.paused === true;
    await db.write("UPDATE ai_assistance_runtime SET paused = ? WHERE singleton = 1", [runtime.paused ? 1 : 0]);
  }
}

const isOnline = (runtime: Runtime) => runtime.workerReady && runtime.heartbeatAt !== null && Date.parse(runtime.heartbeatAt) > Date.now() - HEARTBEAT_VALID_MS;
function availabilityOf(runtime: Runtime): ChatState["availability"] {
  if (runtime.paused) return "paused";
  if (!runtime.knowledgeReady) return "unavailable";
  return isOnline(runtime) && runtime.workerVersion === runtime.version ? "ready" : "offline";
}
const template = (runtime: Runtime, kind: string, language: string) => runtime.templates.find((entry) => entry.kind === kind && entry.language === language)?.answer ?? null;

function toJob(row: Record<string, unknown>): Job {
  return {
    id: String(row.id), sessionId: String(row.session_id), language: String(row.language), text: String(row.body), sku: row.sku === null ? null : String(row.sku), version: row.knowledge_version === null ? null : String(row.knowledge_version),
    expiresAt: Date.parse(fromSqlTime(row.expires_at)), ambiguous: Number(row.context_ambiguous) === 1, userMessage: row.user_message === null ? null : Number(row.user_message),
  };
}

async function addMessage(db: MysqlRunner, sessionId: string, role: "user" | "assistant", text: string, status = "complete", source?: { basis: string; sourceIds: string[] }) {
  const id = randomUUID();
  await db.write("INSERT INTO ai_assistance_messages (id, session_id, author, body, status, response_basis, source_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, sessionId, role, text, status, source?.basis ?? null, source ? JSON.stringify(source.sourceIds) : null, at()]);
  return id;
}

async function handOff(db: MysqlRunner, runtime: Runtime, sessionId: string, language: string) {
  const text = template(runtime, "handoff", language);
  if (text !== null) await addMessage(db, sessionId, "assistant", text, "handoff");
}

const finishJob = (db: MysqlRunner, id: string, state: "complete" | "handoff") => db.write("UPDATE ai_assistance_jobs SET state = ?, lease_token = NULL WHERE id = ?", [state, id]);

async function claimJob(db: MysqlRunner, availability: string) {
  if (availability !== "ready") return { job: null };
  const active = await db.rows(`SELECT ${JOB_COLUMNS}, state FROM ai_assistance_jobs WHERE state IN ('queued', 'processing') ORDER BY created_at, id`);
  const row = active[0];
  if (!row || active.some(({ state }) => state === "processing")) return { job: null };
  const job = toJob(row);
  const leaseToken = randomUUID();
  await db.write("UPDATE ai_assistance_jobs SET state = 'processing', lease_token = ? WHERE id = ?", [leaseToken, job.id]);
  const history = await db.rows("SELECT author, body FROM ai_assistance_messages WHERE session_id = ? AND seq < ? ORDER BY seq DESC LIMIT 8", [job.sessionId, job.userMessage ?? -1]);
  return { job: {
    id: job.id, leaseToken, knowledgeVersion: job.version, text: job.text, language: job.language, sku: job.sku, expiresAt: new Date(job.expiresAt).toISOString(),
    history: history.reverse().map(({ author, body }) => ({ role: author, text: [...String(body)].slice(0, 800).join("") })), contextAmbiguous: job.ambiguous,
  } };
}

async function completeJob(db: MysqlRunner, runtime: Runtime, availability: string, payload: Payload) {
  const [row] = await db.rows(`SELECT ${JOB_COLUMNS} FROM ai_assistance_jobs WHERE id = ? AND state = 'processing' AND lease_token = ?`, [String(payload.jobId).toLowerCase(), String(payload.leaseToken).toLowerCase()]);
  if (!row) return { accepted: false };
  const job = toJob(row);
  const workerSku = typeof payload.resolvedSku === "string" ? payload.resolvedSku.trim() : null;
  const sku = job.sku ?? workerSku;
  const forSku = (entry: KnowledgeEntry) => entry.sku === undefined || (sku !== null && normalSku(entry.sku) === normalSku(sku));
  const current = availability === "ready" && job.expiresAt > Date.now() && job.version === payload.knowledgeVersion && job.version === runtime.version
    && (workerSku === null || job.sku === null || normalSku(workerSku) === normalSku(job.sku));
  const entries = current ? await knowledge(db, runtime.version) : [];
  const response = payload.response as GeneratedResponse | undefined;
  let accepted = false;
  if (current && response) {
    accepted = job.ambiguous
      ? response.basis === "general" && response.kind !== "answer"
      : response.sourceIds.every((id) => entries.some((entry) => entry.id === id && forSku(entry)));
    if (accepted) await addMessage(db, job.sessionId, "assistant", response.text, response.kind === "handoff" ? "handoff" : "complete", response);
  } else if (current && !job.ambiguous) {
    const entry = entries.find((item) => item.id === payload.answerId && item.language === job.language && item.kind !== "handoff" && forSku(item));
    accepted = entry !== undefined;
    if (entry) await addMessage(db, job.sessionId, "assistant", entry.answer);
  }
  if (!accepted) await handOff(db, runtime, job.sessionId, job.language);
  await finishJob(db, job.id, accepted && response?.kind !== "handoff" ? "complete" : "handoff");
  return { accepted };
}

const refusal = (error: string, status: number) => ({ error, status });

// Limits new sessions for everyone together, so changing addresses does not get around it.
async function mayOpenSession(db: MysqlRunner) {
  const [row] = await db.rows("SELECT window_start, used FROM ai_assistance_limits WHERE name = 'sessions'");
  const fresh = !row || Date.parse(fromSqlTime(row.window_start)) < Date.now() - 60_000;
  const used = fresh ? 1 : Number(row.used) + 1;
  if (!row) await db.write("INSERT INTO ai_assistance_limits (name, window_start, used) VALUES ('sessions', ?, 1)", [at()]);
  else if (fresh) await db.write("UPDATE ai_assistance_limits SET window_start = ?, used = 1 WHERE name = 'sessions'", [at()]);
  else if (used <= 101) await db.write("UPDATE ai_assistance_limits SET used = ? WHERE name = 'sessions'", [used]);
  return used <= 100;
}

async function sendMessage(db: MysqlRunner, runtime: Runtime, availability: string, sessionId: string, language: string, payload: Payload) {
  const text = String(payload.text);
  const requestId = String(payload.requestId).toLowerCase();
  const [jobs] = await db.rows(`SELECT COUNT(*) AS total, COALESCE(SUM(created_at > ?), 0) AS recent, COALESCE(SUM(state IN ('queued', 'processing')), 0) AS active, COALESCE(SUM(request_id = ?), 0) AS same
    FROM ai_assistance_jobs WHERE session_id = ?`, [at(-60_000), requestId, sessionId]);
  if (Number(jobs.same) > 0) return null; // The same message sent again.
  if (Number(jobs.recent) >= 10 || Number(jobs.total) >= 200) return refusal("Please try again later.", 429);
  if (Number(jobs.active) > 0) return refusal("Wait for the current reply.", 409);
  // Whole product codes only: DEMO is never read out of DEMO-X. A page's product and another one named in the
  // message are ambiguous, and must not select a product answer.
  const entries = await knowledge(db, runtime.version);
  const words = new Set(text.toLowerCase().split(/[^\p{L}\p{N}_-]+/u));
  const products = new Set(entries.flatMap(({ sku }) => sku && words.has(normalSku(sku)) ? [normalSku(sku)] : []));
  if (typeof payload.sku === "string" && payload.sku.trim()) products.add(normalSku(payload.sku));
  const [product] = products;
  const ambiguous = products.size > 1;
  const sku = ambiguous || !product ? null : entries.flatMap((entry) => entry.sku && normalSku(entry.sku) === product ? [entry.sku] : []).sort()[0] ?? product;
  const messageId = await addMessage(db, sessionId, "user", text);
  const [message] = await db.rows("SELECT seq FROM ai_assistance_messages WHERE id = ?", [messageId]);
  await db.write(`INSERT INTO ai_assistance_jobs (id, session_id, request_id, body, language, sku, knowledge_version, state, context_ambiguous, user_message, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [randomUUID(), sessionId, requestId, text, language, sku, runtime.version, availability === "ready" ? "queued" : "handoff", ambiguous ? 1 : 0, Number(message.seq), at(), at(JOB_LIFETIME_MS)]);
  if (availability !== "ready") await handOff(db, runtime, sessionId, language);
  return null;
}

async function chat(db: MysqlRunner, runtime: Runtime, availability: ChatState["availability"], action: string, payload: Payload) {
  const language = String(payload.language ?? "en");
  const tokenHash = String(payload.tokenHash);
  const [session] = await db.rows("SELECT id FROM ai_assistance_sessions WHERE token_hash = ?", [tokenHash]);
  let sessionId = session ? String(session.id) : null;
  if (!sessionId && action === "session") {
    if (!await mayOpenSession(db)) return refusal("Please try again later.", 429);
    sessionId = randomUUID();
    await db.write("INSERT INTO ai_assistance_sessions (id, token_hash, created_at) VALUES (?, ?, ?)", [sessionId, tokenHash, at()]);
  }
  if (!sessionId) return refusal("Chat session expired.", 401);
  if (action === "send") {
    const refused = await sendMessage(db, runtime, availability, sessionId, language, payload);
    if (refused) return refused;
  }
  const messages = await db.rows("SELECT id, author, body, status, created_at FROM ai_assistance_messages WHERE session_id = ? ORDER BY seq", [sessionId]);
  const [active] = await db.rows("SELECT COUNT(*) AS jobs FROM ai_assistance_jobs WHERE session_id = ? AND state IN ('queued', 'processing')", [sessionId]);
  return {
    messages: messages.map((row) => ({ id: row.id, role: row.author, text: row.body, status: row.status, createdAt: fromSqlTime(row.created_at) })),
    availability, pending: Number(active.jobs) > 0, greeting: template(runtime, "greeting", language), handoff: template(runtime, "handoff", language),
  } satisfies ChatState;
}

export function runAssistanceCommand(action: string, payload: Payload): Promise<Record<string, unknown>> {
  startAssistanceCleanup();
  return inTurn(() => mysqlTransaction(async (db) => {
    const runtime = await lockRuntime(db);
    await applyChange(db, runtime, action, payload);
    const availability = availabilityOf(runtime);
    // Work that expired or lost its knowledge is handed to a person on every operation, also on heartbeats.
    const active = await db.rows(`SELECT ${JOB_COLUMNS} FROM ai_assistance_jobs WHERE state IN ('queued', 'processing') ORDER BY created_at, id`);
    let queuedJobs = active.length;
    for (const job of active.map(toJob)) {
      if (availability === "ready" && job.expiresAt > Date.now() && job.version === runtime.version) continue;
      await handOff(db, runtime, job.sessionId, job.language);
      await finishJob(db, job.id, "handoff");
      queuedJobs--;
    }
    if (action === "knowledge" || action === "heartbeat") return { ok: true };
    if (action === "status" || action === "pause") return {
      enabled: true, paused: runtime.paused, workerOnline: isOnline(runtime), knowledgeReady: runtime.knowledgeReady, knowledgeVersion: runtime.version, queuedJobs, lastHeartbeat: runtime.heartbeatAt,
    };
    if (action === "claim") return claimJob(db, availability);
    if (action === "complete") return completeJob(db, runtime, availability, payload);
    if (action === "session" || action === "messages" || action === "send") return chat(db, runtime, availability, action, payload);
    throw new Error("Unsupported assistant operation.");
  }));
}

export async function isAssistanceReady(): Promise<boolean> {
  const [row] = await mysqlRun((db) => db.rows("SELECT paused, knowledge_ready, snapshot_version, worker_ready, worker_version, heartbeat_at FROM ai_assistance_runtime WHERE singleton = 1"));
  if (!row) return false;
  return availabilityOf({
    paused: Number(row.paused) === 1, knowledgeReady: Number(row.knowledge_ready) === 1, version: row.snapshot_version ?? null, templates: [],
    workerReady: Number(row.worker_ready) === 1, workerVersion: row.worker_version ?? null, heartbeatAt: row.heartbeat_at ? fromSqlTime(row.heartbeat_at) : null,
  }) === "ready";
}

export async function removeOldConversations() {
  await mysqlRun(async (db) => {
    await db.write("DELETE FROM ai_assistance_sessions WHERE created_at < ?", [at(-SESSION_LIFETIME_MS)]);
    await db.write("DELETE FROM ai_assistance_limits WHERE window_start < ?", [at(-60 * 60_000)]);
  });
}

// Conversations are kept for 30 days, also when the assistant is switched off later.
let cleanup: ReturnType<typeof setInterval> | undefined;
export function startAssistanceCleanup() {
  if (cleanup) return;
  const run = () => { void removeOldConversations().catch((error) => console.error("Assistant retention failed", { code: (error as { code?: string } | null)?.code })); };
  cleanup = setInterval(run, CLEANUP_EVERY_MS);
  cleanup.unref?.();
  setTimeout(run, 60_000).unref?.();
}
