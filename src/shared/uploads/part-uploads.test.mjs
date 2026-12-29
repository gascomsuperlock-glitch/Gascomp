import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, realpath, rm, truncate, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { resolveAppModules } from "../lib/test-modules.mjs";

resolveAppModules();
const root = await realpath(await mkdtemp(path.join(tmpdir(), "gascomp-uploads-")));
const original = { GASCOMP_FILES_DIR: process.env.GASCOMP_FILES_DIR, GASCOMP_DATA_SERVICE: process.env.GASCOMP_DATA_SERVICE };
const { PART_BYTES, MAX_PARTS, encodeReference } = await import("./part-policy.ts");
const { postUploadPart } = await import("./server/part-route.ts");
const { submitUploadedFiles } = await import("./server/uploaded-files.ts");
const { submitInParts, UPLOAD_INTERRUPTED_ERROR } = await import("./part-uploader.ts");
const SITE = "https://support.example";
const uploads = path.join(root, "uploads");
const folders = () => readdir(uploads).catch(() => []);
const post = (id, index, body, headers = {}) => postUploadPart(
  new Request(`${SITE}/uploads/${id}/${index}`, { method: "POST", headers: { origin: SITE, "content-type": "application/octet-stream", ...headers }, body }),
  { params: Promise.resolve({ uploadId: id, index: String(index) }) },
);
const bytes = (size, seed = 7) => Uint8Array.from({ length: size }, (_, index) => (index * seed + (index >> 10)) & 255);

// The browser side talks to the real route. `network` decides what happens to each part request.
let network;
let sentParts;
class RoutedXHR {
  upload = {};
  status = 0;
  response = null;
  headers = {};
  open(method, url) { this.url = url; }
  setRequestHeader(name, value) { this.headers[name] = value; }
  abort() { this.aborted = true; }
  async send(part) {
    const [, , id, index] = this.url.split("/");
    sentParts.push(Number(index));
    const outcome = network(Number(index), sentParts.length);
    if (outcome === "stall") return;
    this.upload.onprogress({ loaded: part.size });
    if (outcome === "drop") return this.onerror();
    if (outcome === "proxy-error") { this.status = 502; return this.onload(); }
    this.upload.onload();
    const response = await post(id, index, await part.arrayBuffer());
    if (outcome === "lost-answer") return this.onerror();
    this.status = response.status;
    this.response = await response.json();
    this.onload();
  }
}
globalThis.XMLHttpRequest = RoutedXHR;

// Retry pauses pass immediately; the longer stall timers stay real.
const realSetTimeout = globalThis.setTimeout;
let pauses;
function skipPauses(t) {
  pauses = [];
  t.after(() => { globalThis.setTimeout = realSetTimeout; });
  globalThis.setTimeout = (run, ms, ...rest) => {
    if (ms >= 40_000 && !(network.stalls && ms === 40_000)) return realSetTimeout(run, ms, ...rest).unref();
    pauses.push(ms);
    return realSetTimeout(run, 0, ...rest);
  };
}
const received = [];
const server = (result = { success: true }) => async (form) => {
  const answer = await submitUploadedFiles("test", form, ["photos", "video"], 72 * 1024 * 1024, async (data) => { received.push(data); return { status: 200, body: result }; });
  return answer.body;
};

beforeEach(async () => {
  await rm(uploads, { recursive: true, force: true });
  Object.assign(process.env, { GASCOMP_FILES_DIR: root, GASCOMP_DATA_SERVICE: "mysql" });
  network = () => "ok";
  sentParts = [];
  received.length = 0;
});
after(async () => {
  await rm(root, { recursive: true, force: true });
  for (const [key, value] of Object.entries(original)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
});

test("files arrive byte for byte with their name, type and order, and the parts are removed", async () => {
  const video = new File([bytes(PART_BYTES * 2 + 123)], "Kompor \"rusak\" é.mov", { type: "video/quicktime" });
  const form = new FormData();
  form.set("name", "Uji");
  form.append("photos", new File([bytes(10, 3)], "a.jpg", { type: "image/jpeg" }));
  form.append("photos", new File([bytes(PART_BYTES, 5)], "b.png", { type: "image/png" }));
  form.set("video", video);
  const progress = [];
  assert.deepEqual(await submitInParts(form, (value) => progress.push(value), server()), { success: true });
  assert.deepEqual(sentParts, [0, 0, 0, 1, 2]);
  const [data] = received;
  assert.equal(data.get("name"), "Uji");
  assert.deepEqual(data.getAll("photos").map(({ name, type, size }) => [name, type, size]), [["a.jpg", "image/jpeg", 10], ["b.png", "image/png", PART_BYTES]]);
  assert.deepEqual([data.get("video").name, data.get("video").type], [video.name, video.type]);
  assert.ok(Buffer.from(await data.get("video").arrayBuffer()).equals(Buffer.from(await video.arrayBuffer())));
  assert.deepEqual(await folders(), []);
  const percents = progress.filter(({ phase }) => phase === "uploading").map(({ percent }) => percent);
  assert.deepEqual(percents, percents.toSorted((a, b) => a - b));
  assert.equal(percents.at(-1), 100);
});

test("dropped, stalled and unconfirmed parts are sent again without repeating the others", async (t) => {
  skipPauses(t);
  const outcomes = { 2: "drop", 3: "lost-answer", 5: "proxy-error" };
  network = (_, request) => outcomes[request] ?? "ok";
  const video = new File([bytes(PART_BYTES * 3)], "v.mp4", { type: "video/mp4" });
  const form = new FormData(); form.set("video", video);
  assert.equal((await submitInParts(form, () => {}, server())).success, true);
  assert.deepEqual(sentParts, [0, 1, 1, 1, 2, 2]);
  assert.ok(Buffer.from(await received[0].get("video").arrayBuffer()).equals(Buffer.from(await video.arrayBuffer())));
});

test("a stalled part is cancelled and sent again", async (t) => {
  network = (_, request) => request === 1 ? "stall" : "ok";
  network.stalls = true;
  skipPauses(t);
  const form = new FormData(); form.set("video", new File([bytes(5)], "v.mp4"));
  assert.equal((await submitInParts(form, () => {}, server())).success, true);
  assert.deepEqual(sentParts, [0, 0]);
});

test("after giving up, the next click continues from the last confirmed part", async (t) => {
  network = (index) => index === 1 ? "drop" : "ok";
  skipPauses(t);
  const form = new FormData(); form.set("video", new File([bytes(PART_BYTES * 2)], "v.mp4"));
  assert.deepEqual(await submitInParts(form, () => {}, server()), { error: UPLOAD_INTERRUPTED_ERROR });
  assert.equal(received.length, 0);
  assert.deepEqual(sentParts, [0, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(pauses, [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]);
  sentParts = [];
  network = () => "ok";
  assert.equal((await submitInParts(form, () => {}, server())).success, true);
  assert.deepEqual(sentParts, [1]);
});

test("a rejected form keeps its parts, and expired parts are uploaded again without asking", async () => {
  const form = new FormData(); form.set("video", new File([bytes(PART_BYTES + 1)], "v.mp4"));
  assert.deepEqual(await submitInParts(form, () => {}, server({ error: "Invalid" })), { error: "Invalid" });
  assert.equal((await folders()).length, 1);
  await rm(uploads, { recursive: true });
  assert.equal((await submitInParts(form, () => {}, server())).success, true);
  assert.deepEqual(sentParts, [0, 1, 0, 1]);
  assert.equal(received.length, 2);
});

test("the complete form is sent when parts are not accepted, and cancelling sends nothing", async () => {
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  const form = new FormData(); form.set("video", new File([bytes(9)], "v.mp4"));
  let whole;
  await submitInParts(form, () => {}, async (data) => { whole = data; return { success: true }; });
  assert.ok(whole.get("video") instanceof File);
  const controller = new AbortController(); controller.abort();
  assert.deepEqual(await submitInParts(form, () => {}, () => assert.fail("sent"), controller.signal), { error: UPLOAD_INTERRUPTED_ERROR });
});

test("the part route refuses foreign, oversized, misplaced and empty parts", async () => {
  const id = crypto.randomUUID();
  assert.equal((await post(id, 0, bytes(1), { origin: "https://evil.example" })).status, 403);
  assert.equal((await post(id, 0, bytes(PART_BYTES + 1))).status, 413);
  assert.equal((await post(id, 0, bytes(1), { "content-type": "text/plain" })).status, 415);
  for (const [folder, index] of [["../secret", 0], ["ABC", 0], [id, MAX_PARTS], [id, "-1"], [id, "1.5"], [id, "x"]]) assert.equal((await post(folder, index, bytes(1))).status, 400);
  assert.equal((await post(id, 0, new Uint8Array())).status >= 400, true);
  assert.deepEqual(await folders(), []);
  assert.equal((await post(id, MAX_PARTS - 1, bytes(PART_BYTES))).status, 200);
});

test("damaged references, incomplete uploads and oversized totals never reach the form handler", async () => {
  const id = crypto.randomUUID();
  await post(id, 0, bytes(100));
  const submit = (...values) => {
    const form = new FormData();
    for (const value of values) form.append("photos", value);
    return submitUploadedFiles("test", form, ["photos"], 72 * 1024 * 1024, () => assert.fail("submitted"));
  };
  const reference = (size, upload = id) => encodeReference({ id: upload, name: "a", type: "", size });
  for (const value of ["uploaded-file:{", "uploaded-file:null", reference(100, "../../etc"), reference(0), reference(1.5), reference(51 * 1024 * 1024)]) assert.equal((await submit(value)).status, 400);
  for (const size of [99, 101, PART_BYTES + 100]) assert.deepEqual([(await submit(reference(size))).status, (await submit(reference(size))).body.uploadsMissing], [410, true]);
  assert.equal((await submit(reference(40 * 1024 * 1024), reference(40 * 1024 * 1024))).status, 413);
  assert.equal((await submit(...Array(7).fill(reference(100)))).status, 413);
});

const upload = async (size = 10) => { const id = crypto.randomUUID(); await post(id, 0, bytes(size)); return id; };
const named = (id, order = id) => {
  const form = new FormData(); form.set("order", order); form.set("video", encodeReference({ id, name: "v", type: "", size: 10 }));
  return form;
};

test("submissions wait for their turn, per form, and one upload is used once at a time", async (t) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const started = [];
  const submit = (name, id, order) => submitUploadedFiles(name, named(id, order), ["video"], 100, async (form) => { started.push(form.get("order")); await gate; return { status: 200, body: {} }; });
  const ids = await Promise.all(Array.from({ length: 6 }, () => upload()));
  const running = ids.slice(0, 5).map((id, index) => submit("one", id, String(index)));
  await new Promise((resolve) => realSetTimeout(resolve, 50));
  assert.deepEqual(started.toSorted(), ["0", "1", "2", "3"]);
  assert.equal((await submit("one", ids[0], "same upload")).status, 503);
  const other = submit("two", ids[5], "other form");
  await new Promise((resolve) => realSetTimeout(resolve, 50));
  assert.ok(started.includes("other form") && !started.includes("4"));
  release();
  assert.deepEqual((await Promise.all([...running, other])).map(({ status }) => status), Array(6).fill(200));
  assert.ok(started.includes("4"));
  // A turn that never comes ends as busy, and the queue keeps working afterwards.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let finish;
  const held = new Promise((resolve) => { finish = resolve; });
  const hold = (id) => submitUploadedFiles("three", named(id), ["video"], 100, async () => { await held; return { status: 200, body: {} }; });
  const holding = ids.slice(0, 4).map(hold);
  const late = hold(ids[4]);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(45_000);
  assert.equal((await late).status, 503);
  finish();
  await Promise.all(holding);
  assert.equal((await hold(ids[4])).status, 200);
});

test("a repeated form gets the first answer without new files, and an edited one does not", async () => {
  const id = await upload();
  let saved = 0;
  const submit = (order) => submitUploadedFiles("test", named(id, order), ["video"], 100, async () => ({ status: 200, body: { success: true, ticket: ++saved } }));
  const both = await Promise.all([submit("A"), submit("A")]);
  assert.deepEqual([...both, await submit("A")].map(({ body }) => body.ticket), [1, 1, 1]);
  assert.deepEqual(await folders(), []);
  assert.equal((await submit("B")).status, 410);
  assert.equal(saved, 1);
});

test("a lost final answer is recovered by the next click without uploading again", async () => {
  const form = new FormData(); form.set("video", new File([bytes(PART_BYTES + 5)], "v.mp4"));
  const send = server({ success: true });
  await submitInParts(form, () => {}, async (data) => { await send(data); return { error: "Connection lost" }; });
  assert.equal((await submitInParts(form, () => {}, send)).success, true);
  assert.deepEqual(sentParts, [0, 1]);
  assert.equal(received.length, 1);
});

test("overlapping submissions in one tab keep their own files", async () => {
  const forms = ["a", "b"].map((name) => { const form = new FormData(); form.set("video", new File([bytes(PART_BYTES + 1)], name)); return form; });
  const results = await Promise.all(forms.map((form) => submitInParts(form, () => {}, async (data) => ({ error: typeof data.get("video") }))));
  assert.deepEqual(results, [{ error: "string" }, { error: "string" }]);
});

test("abandoned uploads are deleted, and the oldest give way when the space is used up", async (t) => {
  const [abandoned, oldest, customer] = [await upload(), await upload(), crypto.randomUUID()];
  const past = new Date(Date.now() - 3 * 60 * 60_000);
  await utimes(path.join(uploads, abandoned), past, past);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 61_000 });
  await post(oldest, 1, bytes(10));
  assert.deepEqual(await folders(), [oldest]);
  // Tiny parts count as 64 KB each. Keeping an old upload fresh must not save it.
  await Promise.all(Array.from({ length: 32 }, (_, index) => writeFile(path.join(uploads, oldest, `${index + 2}.part`), "x")));
  await writeFile(path.join(uploads, oldest, "40.part"), "");
  await truncate(path.join(uploads, oldest, "40.part"), 1022 * 1024 * 1024);
  await new Promise((resolve) => realSetTimeout(resolve, 20));
  await post(customer, 0, bytes(PART_BYTES));
  t.mock.timers.tick(61_000);
  await post(oldest, 0, bytes(1));
  assert.equal((await post(customer, 1, bytes(PART_BYTES))).status, 200);
  assert.deepEqual((await readdir(path.join(uploads, customer))).toSorted(), ["0.part", "1.part"]);
  assert.ok((await readdir(path.join(uploads, oldest)).catch(() => [])).length <= 1);
});

test("cleanup continues after a restart and ignores entries that the app did not create", async () => {
  const { startUploadCleanup } = await import("./server/part-store.ts");
  const [abandoned, active] = [await upload(), await upload()];
  await writeFile(path.join(uploads, "stray.txt"), "x");
  await mkdir(path.join(uploads, ".hidden"));
  const past = new Date(Date.now() - 3 * 60 * 60_000);
  for (const name of [abandoned, ".hidden"]) await utimes(path.join(uploads, name), past, past);
  startUploadCleanup();
  for (let i = 0; i < 100 && (await folders()).includes(abandoned); i++) await new Promise((resolve) => realSetTimeout(resolve, 10));
  assert.deepEqual((await folders()).toSorted(), [".hidden", active, "stray.txt"].toSorted());
});
