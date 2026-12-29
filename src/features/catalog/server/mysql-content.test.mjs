import assert from "node:assert/strict";
import { readFile, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, filesRoot, resetDatabase, storedFiles } from "../../../shared/integrations/mysql/test-database.mjs";

const snapshot = JSON.parse(await readFile(new URL("../data/catalog-snapshot.json", import.meta.url), "utf8"));
const { mysqlRun, mysqlTransaction } = await import("../../../shared/integrations/mysql/server.ts");
const { writePrivateFile } = await import("../../../shared/storage/private-files.ts");
let instance = 0;
let catalog;
// Each import with a new query is a fresh process: nothing is remembered from earlier loads.
const start = () => import(`./mysql-content.ts?${++instance}`);
beforeEach(async () => { await resetDatabase(); catalog = await start(); });
after(closeDatabase);

const draft = (id, change = {}) => ({ id, slug: id, sku: id.toUpperCase(), name: `Product ${id}`, model: "", description: "", tone: "orange", published: false, archived: false, everPublished: false, attributes: [], variations: [], images: [], videos: [], issues: [], faqs: [], ...change });
const changes = (products, change = {}) => ({ mode: "changes", products, removedProductIds: [], settings: {}, ...change });
const writes = () => faults.statements.filter((sql) => /^(INSERT|UPDATE|DELETE).*catalog_/.test(sql)).map((sql) => sql.split(" ").slice(0, 3).join(" "));
const count = () => mysqlRun(async (db) => Number((await db.rows("SELECT COUNT(*) AS n FROM catalog_products"))[0].n));
const find = (content, id) => content.products.find((product) => product.id === id);
const published = snapshot.products.filter((product) => product.published);

test("visitors see the bundled catalog without writing; the first admin load copies it once", async () => {
  const visible = await catalog.loadMysqlPublicContent();
  assert.deepEqual(visible.products.filter(({ published: shown }) => shown).map(({ id }) => id), published.map(({ id }) => id));
  assert.deepEqual(writes(), []);
  const [first, second] = await Promise.all([catalog.readMysqlContent(), catalog.readMysqlContent()]);
  assert.deepEqual(first, second);
  assert.deepEqual(first.products.map(({ id }) => id), snapshot.products.map(({ id }) => id));
  assert.equal(await count(), snapshot.products.length);
  assert.equal(writes().length, snapshot.products.length + 1);
  for (const product of snapshot.products) {
    const copy = find(first, product.id);
    for (const key of ["slug", "sku", "name", "model", "description", "tone", "published", "archived", "everPublished", "issues", "faqs"]) assert.deepEqual(copy[key], product[key], `${product.sku} ${key}`);
    assert.deepEqual(copy.images.map(({ url }) => url), product.images.map(({ url }) => url));
    assert.deepEqual(copy.videos.map(({ videoUrl }) => videoUrl), product.videos.map((video) => video.videoUrl ?? video.youtubeUrl));
  }
});

test("a save changes only what was edited, keeps other edits and is visible at once", async () => {
  await catalog.loadMysqlPublicContent();
  await catalog.saveMysqlContent(changes([draft("another-admin")], { settings: { supportHours: "Tuesday" } }));
  faults.statements = [];
  const edited = { ...published[0], name: "Renamed", faqs: [{ id: "faq", question: "How?", answer: "Like “this” 🔧" }] };
  const saved = await catalog.saveMysqlContent(changes([edited, draft("new", { published: true })], { settings: { whatsappNumber: "628123" } }));
  assert.deepEqual(writes(), ["UPDATE catalog_products SET", "INSERT INTO catalog_products", "UPDATE catalog_settings SET"]);
  assert.deepEqual([saved.whatsappNumber, saved.supportHours], ["628123", "Tuesday"]);
  const stored = await catalog.readMysqlContent();
  assert.deepEqual(stored, saved);
  assert.deepEqual(stored.products.map(({ id }) => id), [...snapshot.products.map(({ id }) => id), "another-admin", "new"]);
  assert.deepEqual(find(stored, edited.id).faqs, edited.faqs);
  const visible = await catalog.loadMysqlPublicContent();
  assert.equal(find(visible, edited.id).name, "Renamed");
  assert.ok(find(visible, "new"));
  assert.equal(find(visible, "another-admin"), undefined);
  faults.statements = [];
  await catalog.saveMysqlContent(changes([edited]));
  assert.deepEqual(writes(), []);
});

test("a printed QR address never changes and its product is archived instead of deleted", async () => {
  await catalog.saveMysqlContent(changes([draft("draft")]));
  const { id, slug } = published[0];
  const moved = await catalog.saveMysqlContent(changes([{ ...published[0], slug: "moved", published: false, everPublished: false }]));
  assert.deepEqual([find(moved, id).slug, find(moved, id).everPublished], [slug, true]);
  const removed = await catalog.saveMysqlContent(changes([], { removedProductIds: [id, "draft"] }));
  assert.deepEqual([find(removed, id).archived, find(removed, id).published, find(removed, "draft")], [true, false, undefined]);
  assert.equal(find(await catalog.loadMysqlPublicContent(), id).archived, true);
  assert.equal(await count(), snapshot.products.length);
  // A full save that no longer mentions a published product keeps it too.
  const full = await catalog.saveMysqlContent({ ...removed, products: removed.products.slice(5) });
  assert.equal(full.products.length, snapshot.products.length);
  assert.ok(removed.products.slice(0, 5).every((product) => !product.everPublished || find(full, product.id).archived));
});

test("invalid content is refused with a reason and nothing is stored", async () => {
  await catalog.readMysqlContent();
  faults.statements = [];
  const photo = { id: "photo", name: "photo.png", alt: "", isPrimary: true };
  for (const [product, reason] of [
    [draft("same-address", { slug: published[0].slug }), /duplicated/],
    [draft("no-name", { name: "" }), /identity/],
    [draft("bad-video", { videos: [{ id: "video", title: "", description: "", youtubeUrl: "https://example.test/video", duration: "" }] }), /unsupported video/],
    [draft("inline", { images: [{ ...photo, dataUrl: "data:image/png;base64,AQID" }] }), /not uploaded/],
    [draft("lost", { images: [{ ...photo, url: "/catalog-files/products/lost/photo.png" }] }), /no longer stored/],
  ]) await assert.rejects(catalog.saveMysqlContent(changes([product])), (error) => error instanceof catalog.CatalogSaveError && reason.test(error.message), product.id);
  assert.deepEqual(writes(), []);
  assert.equal(await count(), snapshot.products.length);
});

test("an outage keeps the last known catalog visible, also after a restart", async (t) => {
  t.mock.method(console, "error", () => {});
  await catalog.saveMysqlContent(changes([draft("visible", { published: true }), draft("secret")]));
  faults.sql = (sql) => /catalog_settings/.test(sql);
  const later = Date.now() + 60_000;
  t.mock.method(Date, "now", () => later);
  for (const running of [catalog, await start()]) {
    const visible = await running.loadMysqlPublicContent();
    assert.ok(find(visible, "visible"));
    assert.equal(find(visible, "secret"), undefined);
    await assert.rejects(running.readMysqlContent());
  }
  // Another request within the next seconds does not ask the database again.
  faults.statements = [];
  await catalog.loadMysqlPublicContent();
  assert.deepEqual(faults.statements, []);
  // Drafts are only in the private backup, never below the folder that is served publicly.
  assert.deepEqual(await storedFiles(), ["catalog-backup/content.json"]);
});

test("a slow database does not hold back visitors who can see the previous catalog", async (t) => {
  await catalog.saveMysqlContent(changes([draft("visible", { published: true })]));
  let finish;
  const busy = mysqlTransaction(() => new Promise((resolve) => { finish = resolve; }));
  while (!finish) await new Promise((resolve) => setTimeout(resolve, 5));
  t.mock.method(Date, "now", () => 1e15);
  const started = performance.now();
  assert.ok(find(await catalog.loadMysqlPublicContent(), "visible"));
  assert.ok(performance.now() - started < 5_000);
  finish();
  await busy;
});

test("a lost database seeds from the last saved catalog, and a damaged backup is ignored", async (t) => {
  t.mock.method(console, "error", () => {});
  await catalog.saveMysqlContent(changes([draft("kept")]));
  const erase = () => mysqlRun(async (db) => { await db.write("DELETE FROM catalog_products"); await db.write("DELETE FROM catalog_settings"); });
  await erase();
  assert.ok(find(await (await start()).readMysqlContent(), "kept"));
  await erase();
  await writeFile(path.join(filesRoot, "catalog-backup/content.json"), "{\"products\":");
  assert.equal((await (await start()).readMysqlContent()).products.length, snapshot.products.length);
});

test("replaced media stays for a day and only unused files are removed", async () => {
  const file = (name) => `products/media/${name}.png`;
  const image = (name) => ({ id: name, name, alt: "", isPrimary: true, url: `/catalog-files/${file(name)}` });
  const age = (name) => utimes(path.join(filesRoot, "catalog", file(name)), new Date(Date.now() - 2 * 86_400_000), new Date(Date.now() - 2 * 86_400_000));
  for (const name of ["first", "second", "abandoned", "uploading"]) await writePrivateFile(`catalog/${file(name)}`, new Blob([name]));
  await catalog.saveMysqlContent(changes([draft("media", { images: [image("first")] })]));
  for (const name of ["first", "second", "abandoned"]) await age(name);
  // The answer of this save is lost after the commit, so the administrator saves again.
  faults.commit = "after";
  await assert.rejects(catalog.saveMysqlContent(changes([draft("media", { images: [image("second")] })])));
  faults.commit = null;
  await catalog.saveMysqlContent(changes([draft("media", { images: [image("second")] })]));
  await catalog.removeUnusedFiles();
  const media = async () => (await storedFiles()).filter((name) => name.startsWith("catalog/")).map((name) => path.basename(name, ".png"));
  assert.deepEqual(await media(), ["first", "second", "uploading"]);
  await age("first");
  await catalog.removeUnusedFiles();
  assert.deepEqual(await media(), ["second", "uploading"]);
});

test("a file that another product names by its full address is still in use", async () => {
  const path_ = "products/first/clip.mp4";
  await writePrivateFile(`catalog/${path_}`, new Blob(["video"]));
  const guide = (id, url) => draft(id, { videos: [{ id: "video", title: "Guide", description: "", youtubeUrl: url, duration: "" }] });
  await catalog.saveMysqlContent(changes([guide("first", `/catalog-files/${path_}`), guide("second", `https://support.example.test/catalog-files/${path_}`)]));
  const saved = await catalog.saveMysqlContent(changes([], { removedProductIds: ["first"] }));
  assert.equal(find(saved, "second").videos[0].videoUrl, `/catalog-files/${path_}`);
  await utimes(path.join(filesRoot, "catalog", path_), new Date(0), new Date(0));
  await catalog.removeUnusedFiles();
  assert.ok((await storedFiles()).includes(`catalog/${path_}`));
});

test("saves that end together leave the newest catalog visible and in the backup", async () => {
  for (let round = 0; round < 8; round++) {
    await Promise.all(["a", "b", "c"].map((name) => catalog.saveMysqlContent(changes([draft(`${name}${round}`, { published: true })]))));
    const stored = await catalog.readMysqlContent();
    assert.deepEqual(JSON.parse(await readFile(path.join(filesRoot, "catalog-backup/content.json"), "utf8")), stored);
    assert.deepEqual((await catalog.loadMysqlPublicContent()).products.at(-1), stored.products.at(-1));
  }
});
