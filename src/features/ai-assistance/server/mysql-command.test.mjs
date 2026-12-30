import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, resetDatabase } from "../../../shared/integrations/mysql/test-database.mjs";

const { isAssistanceReady, removeOldConversations, runAssistanceCommand: run } = await import("./mysql-command.ts");
const { snapshotVersion } = await import("../model/validation.ts");
const { mysqlRun, toSqlTime } = await import("../../../shared/integrations/mysql/server.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const templates = ["en", "id"].flatMap((language) => ["greeting", "clarification", "handoff"].map((kind) => ({ id: `${kind}-${language}`, kind, language, questions: ["-"], answer: `${kind} ${language}` })));
const knowledge = (...answers) => {
  const entries = [...templates, ...answers.map((answer) => ({ kind: "answer", language: "en", questions: ["How?"], ...answer }))];
  return { version: snapshotVersion(entries), entries };
};
const snapshot = knowledge({ id: "general", answer: "General answer" }, { id: "demo", sku: "DEMO", answer: "Demo answer" }, { id: "demo-x", sku: "DEMO-X", answer: "Demo X answer" });
const tokenHash = "a".repeat(64);
const past = (ms) => toSqlTime(new Date(Date.now() - ms).toISOString());
async function goOnline(content = snapshot) {
  await run("pause", { paused: false });
  await run("knowledge", { ready: true, snapshot: content });
  await run("heartbeat", { ready: true, knowledgeVersion: content.version });
}
const send = (text, change = {}) => run("send", { tokenHash, language: "en", requestId: randomUUID(), text, ...change });
const complete = (job, result) => run("complete", { jobId: job.id, leaseToken: job.leaseToken, knowledgeVersion: job.knowledgeVersion, ...result });
const lastMessage = async () => (await run("messages", { tokenHash, language: "en" })).messages.at(-1);

test("a new database keeps the assistant paused, even when its worker is ready", async () => {
  await run("knowledge", { ready: true, snapshot });
  await run("heartbeat", { ready: true, knowledgeVersion: snapshot.version });
  assert.equal(await isAssistanceReady(), false);
  assert.equal((await run("status", {})).paused, true);
  assert.equal((await run("pause", { paused: false })).paused, false);
  assert.equal(await isAssistanceReady(), true);
});

test("a question is claimed once, answered from its source and shown in the conversation", async () => {
  await goOnline();
  assert.equal(await isAssistanceReady(), true);
  const opened = await run("session", { tokenHash, language: "id" });
  assert.deepEqual(opened, { messages: [], availability: "ready", pending: false, greeting: "greeting id", handoff: "handoff id" });
  const requestId = randomUUID();
  const sent = await send("How does it work?", { requestId });
  assert.equal(sent.pending, true);
  assert.equal((await send("How does it work?", { requestId })).messages.length, 1);
  assert.deepEqual(await send("Another question"), { error: "Wait for the current reply.", status: 409 });
  const { job } = await run("claim", {});
  assert.deepEqual([job.text, job.language, job.sku, job.contextAmbiguous, job.history, job.knowledgeVersion], ["How does it work?", "en", null, false, [], snapshot.version]);
  assert.deepEqual(await run("claim", {}), { job: null });
  assert.deepEqual(await complete({ ...job, leaseToken: randomUUID() }, { answerId: "general" }), { accepted: false });
  assert.deepEqual(await complete(job, { response: { text: "A short answer", kind: "answer", basis: "knowledge", sourceIds: ["general"] } }), { accepted: true });
  assert.deepEqual(await complete(job, { answerId: "general" }), { accepted: false });
  const { messages, pending } = await run("messages", { tokenHash, language: "en" });
  assert.equal(pending, false);
  assert.deepEqual(messages.map(({ role, text, status }) => [role, text, status]), [["user", "How does it work?", "complete"], ["assistant", "A short answer", "complete"]]);
  await send("And then?");
  assert.deepEqual((await run("claim", {})).job.history, [{ role: "user", text: "How does it work?" }, { role: "assistant", text: "A short answer" }]);
});

test("a product answer needs that product, named as a whole code", async () => {
  await goOnline();
  await run("session", { tokenHash, language: "en" });
  const ask = async (text, change) => { await send(text, change); return (await run("claim", {})).job; };
  let job = await ask("Is demo-x safe?");
  assert.equal(job.sku, "DEMO-X");
  assert.deepEqual(await complete(job, { answerId: "demo" }), { accepted: false });
  assert.deepEqual([(await lastMessage()).text, (await lastMessage()).status], ["handoff en", "handoff"]);
  job = await ask("Is it safe?", { sku: " demo " });
  assert.equal(job.sku, "DEMO");
  assert.deepEqual(await complete(job, { answerId: "demo" }), { accepted: true });
  job = await ask("Is it safe?");
  assert.deepEqual(await complete(job, { response: { text: "Yes", kind: "answer", basis: "knowledge", sourceIds: ["demo"] } }), { accepted: false });
  job = await ask("Is it safe?");
  assert.deepEqual(await complete(job, { response: { text: "Yes", kind: "answer", basis: "knowledge", sourceIds: ["demo"] }, resolvedSku: "Demo" }), { accepted: true });
});

test("two different products only allow a clarification or a handoff", async () => {
  await goOnline();
  await run("session", { tokenHash, language: "en" });
  await send("What about DEMO-X?", { sku: "DEMO" });
  let { job } = await run("claim", {});
  assert.deepEqual([job.sku, job.contextAmbiguous], [null, true]);
  assert.deepEqual(await complete(job, { response: { text: "Yes", kind: "answer", basis: "general", sourceIds: [] } }), { accepted: false });
  await send("What about DEMO-X?", { sku: "DEMO" });
  ({ job } = await run("claim", {}));
  assert.deepEqual(await complete(job, { response: { text: "Which one?", kind: "clarification", basis: "general", sourceIds: [] } }), { accepted: true });
});

test("without a running worker every question goes to a person at once", async () => {
  await run("pause", { paused: false });
  await run("session", { tokenHash, language: "en" });
  assert.deepEqual([(await send("Hello?")).availability, (await lastMessage()).role], ["unavailable", "user"]);
  await run("knowledge", { ready: true, snapshot });
  const offline = await send("Hello?");
  assert.deepEqual([offline.availability, offline.pending, offline.messages.at(-1).text], ["offline", false, "handoff en"]);
  assert.equal(await isAssistanceReady(), false);
  await run("heartbeat", { ready: true, knowledgeVersion: "b".repeat(64) });
  assert.equal(await isAssistanceReady(), false);
  await goOnline();
  assert.equal((await run("pause", { paused: true })).paused, true);
  assert.equal((await send("Hello?")).availability, "paused");
  assert.equal(await isAssistanceReady(), false);
  await run("pause", { paused: false });
  await mysqlRun((db) => db.write("UPDATE ai_assistance_runtime SET heartbeat_at = ?", [past(31_000)]));
  assert.deepEqual([(await run("status", {})).workerOnline, await isAssistanceReady()], [false, false]);
});

test("an unanswered question expires, and new knowledge withdraws old work", async () => {
  await goOnline();
  await run("session", { tokenHash, language: "en" });
  await send("Hello?");
  const { job } = await run("claim", {});
  await mysqlRun((db) => db.write("UPDATE ai_assistance_jobs SET expires_at = ?", [past(1)]));
  assert.equal((await run("status", {})).queuedJobs, 0);
  assert.deepEqual(await complete(job, { answerId: "general" }), { accepted: false });
  assert.equal((await lastMessage()).text, "handoff en");
  await send("Hello again?");
  assert.equal((await run("status", {})).queuedJobs, 1);
  await goOnline(knowledge({ id: "general", answer: "New answer" }));
  assert.equal((await run("messages", { tokenHash, language: "en" })).pending, false);
  await run("knowledge", { ready: false });
  const status = await run("status", {});
  assert.deepEqual([status.knowledgeReady, status.knowledgeVersion, status.workerOnline], [false, null, false]);
  assert.equal((await run("messages", { tokenHash, language: "en" })).handoff, "handoff en");
});

test("messages and new sessions are limited, and an unknown session is refused", async () => {
  assert.deepEqual(await send("Hello?"), { error: "Chat session expired.", status: 401 });
  await run("session", { tokenHash, language: "en" });
  for (let index = 0; index < 10; index++) assert.equal((await send(`Question ${index}`)).error, undefined);
  assert.deepEqual(await send("One more"), { error: "Please try again later.", status: 429 });
  const opened = [];
  for (let index = 0; index < 100; index++) opened.push(await run("session", { tokenHash: String(index).padStart(64, "0"), language: "en" }));
  assert.equal(opened.filter(({ error }) => error).length, 1);
  await mysqlRun((db) => db.write("UPDATE ai_assistance_limits SET window_start = ?", [past(61_000)]));
  assert.equal((await run("session", { tokenHash: "f".repeat(64), language: "en" })).error, undefined);
});

test("conversations are removed after 30 days", async () => {
  await run("session", { tokenHash, language: "en" });
  await send("Hello?");
  await removeOldConversations();
  assert.equal((await run("messages", { tokenHash, language: "en" })).messages.length, 1);
  await mysqlRun((db) => db.write("UPDATE ai_assistance_sessions SET created_at = ?", [past(30 * 86_400_000 + 1000)]));
  await removeOldConversations();
  assert.deepEqual(await run("messages", { tokenHash, language: "en" }), { error: "Chat session expired.", status: 401 });
  const [left] = await mysqlRun((db) => db.rows("SELECT (SELECT COUNT(*) FROM ai_assistance_messages) + (SELECT COUNT(*) FROM ai_assistance_jobs) AS total"));
  assert.equal(Number(left.total), 0);
});

test("commands that waited through an outage are dropped instead of holding back new ones", async (t) => {
  await goOnline();
  const { mysqlTransaction } = await import("../../../shared/integrations/mysql/server.ts");
  let finish;
  const outage = mysqlTransaction(() => new Promise((resolve) => { finish = resolve; }));
  while (!finish) await new Promise((resolve) => setTimeout(resolve, 5));
  const commands = Promise.allSettled([run("claim", {}), run("claim", {}), run("claim", {})]);
  await new Promise(setImmediate); // The first command has started.
  const later = Date.now() + 20_000;
  t.mock.method(Date, "now", () => later);
  finish();
  await outage;
  assert.deepEqual((await commands).map(({ status }) => status), ["fulfilled", "rejected", "rejected"]);
  assert.deepEqual(await run("claim", {}), { job: null });
});
