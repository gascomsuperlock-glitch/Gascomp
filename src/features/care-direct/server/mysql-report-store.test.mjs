import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, resetDatabase, storedFiles } from "../../../shared/integrations/mysql/test-database.mjs";

const store = await import("./report-store.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const video = (content = "0123456789") => new File([content], "clip.mp4", { type: "video/mp4" });
const report = (change = {}) => ({ name: "Local test", problem: "Synthetic “test” 🔥", whatsapp: "08123456789", orderNumber: "ORDER-1", submissionId: randomUUID(), agreeNoReturn: true, agreeNoReview: true, ...change });
const save = (input, file = video()) => store.saveCareDirectReport(input, file, "video/mp4");

test("a saved report is listed without its internal fields", async () => {
  const saved = await save(report());
  assert.deepEqual(await store.listCareDirectReports(), [saved]);
  assert.equal(saved.problem, "Synthetic “test” 🔥");
  assert.equal(saved.consent.agreeNoReturn, true);
  for (const field of ["fingerprint", "storagePath", "submissionId"]) assert.equal(field in saved, false, field);
  assert.equal((await storedFiles()).length, 1);
  assert.ok((await storedFiles())[0].startsWith(`care-direct/${saved.id}/`));
});

test("sending the same report again returns the first one; different details are refused", async () => {
  const input = report();
  const first = await save(input);
  assert.deepEqual(await save(input), first);
  await assert.rejects(save({ ...input, problem: "Different" }), store.SubmissionConflict);
  await assert.rejects(save(input, video("different")), store.SubmissionConflict);
  assert.equal((await store.listCareDirectReports()).length, 1);
  assert.equal((await storedFiles()).length, 1);
});

test("simultaneous submissions of one report save it once with one video", async () => {
  const input = report();
  const results = await Promise.all([save(input), save(input), save(input)]);
  assert.equal(new Set(results.map((result) => JSON.stringify(result))).size, 1);
  assert.equal((await store.listCareDirectReports()).length, 1);
  assert.equal((await storedFiles()).length, 1);
});

test("a failed insert removes the video, and an unverifiable one keeps it", async () => {
  faults.sql = (sql) => sql.startsWith("INSERT INTO care_direct_reports");
  await assert.rejects(save(report()), /Connection lost/);
  assert.deepEqual(await storedFiles(), []);
  let inserted = false;
  faults.sql = (sql) => { inserted ||= sql.startsWith("INSERT INTO care_direct_reports"); return inserted; };
  await assert.rejects(save(report()), /Connection lost/);
  assert.equal((await storedFiles()).length, 1);
});

test("status updates and deletion", async () => {
  const saved = await save(report());
  const updated = await store.updateCareDirectStatus(saved.id, "resolved");
  assert.equal(updated.status, "resolved");
  assert.equal(updated.createdAt, saved.createdAt);
  assert.deepEqual(await store.listCareDirectReports(), [updated]);
  assert.equal(await store.updateCareDirectStatus(`CD-${randomUUID()}`, "resolved"), null);
  await store.deleteCareDirectReport(saved.id);
  await store.deleteCareDirectReport(saved.id);
  assert.deepEqual(await store.listCareDirectReports(), []);
  assert.deepEqual(await storedFiles(), []);
  assert.equal(await store.updateCareDirectStatus(saved.id, "new"), null);
});

test("video streaming supports ranges", async () => {
  const { id } = await save(report());
  const request = (init) => store.streamCareDirectVideo(new Request("https://example.test/video", init), id);
  assert.equal(await (await request()).text(), "0123456789");
  const part = await request({ headers: { Range: "bytes=-3" } });
  assert.deepEqual([part.status, part.headers.get("content-range"), await part.text()], [206, "bytes 7-9/10", "789"]);
  assert.equal((await request({ headers: { Range: "bytes=99-" } })).status, 416);
  assert.equal((await request({ method: "HEAD" })).headers.get("content-length"), "10");
});

test("an insert that never commits leaves no report and no video", async () => {
  faults.commit = "before";
  await assert.rejects(save(report()), /Connection lost/);
  assert.deepEqual(await store.listCareDirectReports(), []);
  assert.deepEqual(await storedFiles(), []);
  faults.commit = "after";
  const saved = await save(report());
  assert.deepEqual(await store.listCareDirectReports(), [saved]);
  assert.equal((await storedFiles()).length, 1);
});
