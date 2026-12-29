import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { resolveAppModules } from "../../../shared/lib/test-modules.mjs";

const state = { authorized: true };
globalThis.catalogMediaTest = state;
const appModules = resolveAppModules();
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith("/auth/server/session")) return { url: "data:text/javascript,export const getAdminSession = async () => globalThis.catalogMediaTest.authorized;", shortCircuit: true };
  return next(specifier, context);
} });
const { handleCatalogUpload } = await import("./catalog-upload.ts");
const { catalogFileResponse } = await import("./catalog-file-response.ts");
const { encodeReference, PART_BYTES } = await import("../../../shared/uploads/part-policy.ts");
const { savePart } = await import("../../../shared/uploads/server/part-store.ts");
const { writePrivateFile } = await import("../../../shared/storage/private-files.ts");
hooks.deregister();
appModules.deregister();

const root = await mkdtemp(path.join(tmpdir(), "gascomp-catalog-"));
beforeEach(async () => {
  state.authorized = true;
  await rm(root, { recursive: true, force: true });
  Object.assign(process.env, { GASCOMP_DATA_SERVICE: "mysql", GASCOMP_FILES_DIR: root });
});
after(async () => {
  await rm(root, { recursive: true, force: true });
  delete process.env.GASCOMP_DATA_SERVICE;
  delete process.env.GASCOMP_FILES_DIR;
  delete globalThis.catalogMediaTest;
});

const png = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("synthetic image bytes")]);
const upload = (kind, { file = new File([png], "photo.png", { type: "image/png" }), productId = "demo", origin = "https://example.test" } = {}) => {
  const body = new FormData();
  body.append("productId", productId);
  body.append("file", file);
  return handleCatalogUpload(new Request("https://example.test/admin/images/upload", { method: "POST", headers: { origin }, body }), kind);
};
const read = (url, options = {}) => catalogFileResponse(new Request(`https://example.test${url}`, options), { params: Promise.resolve({ path: url.replace(/^\/catalog-files\//, "").split("/") }) });

test("an uploaded photo is stored privately and served to everyone, whole or in ranges", async () => {
  const response = await upload("image");
  assert.equal(response.status, 200);
  const { publicUrl, storagePath } = await response.json();
  assert.match(storagePath, /^products\/demo\/[0-9a-f-]{36}\.png$/);
  assert.equal(publicUrl, `/catalog-files/${storagePath}`);
  const whole = await read(publicUrl);
  assert.deepEqual([whole.status, whole.headers.get("content-type"), whole.headers.get("x-content-type-options"), whole.headers.get("content-length")], [200, "image/png", "nosniff", String(png.length)]);
  assert.match(whole.headers.get("cache-control"), /immutable/);
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), png);
  const part = await read(publicUrl, { headers: { range: "bytes=1-3" } });
  assert.deepEqual([part.status, part.headers.get("content-range"), await part.text()], [206, `bytes 1-3/${png.length}`, "PNG"]);
  assert.equal((await read(publicUrl, { headers: { range: "bytes=999-" } })).status, 416);
  const head = await read(publicUrl, { method: "HEAD" });
  assert.deepEqual([head.status, head.headers.get("content-length"), (await head.arrayBuffer()).byteLength], [200, String(png.length), 0]);
});

test("only an administrator on this site can upload, and only while file storage is ready", async (t) => {
  assert.equal((await upload("image", { origin: "https://untrusted.test" })).status, 403);
  state.authorized = false;
  assert.equal((await upload("image")).status, 401);
  state.authorized = true;
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  assert.equal((await upload("image")).status, 503);
  process.env.GASCOMP_DATA_SERVICE = "mysql";
  t.mock.method(console, "error", () => {});
  process.env.GASCOMP_FILES_DIR = "";
  assert.equal((await upload("image")).status, 503);
});

test("wrong types, disguised files and unsafe owners are refused", async () => {
  const html = "<script>alert(1)</script>";
  for (const [kind, options] of [
    ["image", { file: new File([html], "photo.png", { type: "image/png" }) }],
    ["image", { file: new File([png], "photo.svg", { type: "image/svg+xml" }) }],
    ["image", { file: new File([], "photo.png", { type: "image/png" }) }],
    ["thumbnail", { file: new File([html], "thumbnail.webp", { type: "image/webp" }) }],
    ["video", { file: new File([html], "guide.mp4", { type: "video/mp4" }) }],
    ["video", {}],
    ["image", { productId: "../demo" }],
    ["image", { productId: "" }],
  ]) assert.equal((await upload(kind, options)).status, 400, `${kind} ${options.file?.name} ${options.productId}`);
  assert.equal((await upload("image", { file: new File([png, new Uint8Array(9 * 1024 * 1024)], "large.png", { type: "image/png" }) })).status, 400);
});

test("a video that arrived in parts is put together and stored", async () => {
  const bytes = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.from([0, 0, 2, 0]), Buffer.from("isomiso2"), Buffer.alloc(1024 * 1024, 7)]);
  const reference = { id: randomUUID(), name: "guide.mp4", type: "video/mp4", size: bytes.length };
  for (let start = 0, index = 0; start < bytes.length; start += PART_BYTES, index++) await savePart(reference.id, index, new Blob([bytes.subarray(start, start + PART_BYTES)]));
  const response = await upload("video", { file: encodeReference(reference) });
  assert.equal(response.status, 200);
  const stored = await read((await response.json()).publicUrl);
  assert.equal(stored.headers.get("content-type"), "video/mp4");
  assert.deepEqual(Buffer.from(await stored.arrayBuffer()), bytes);
});

test("nothing outside the catalog media folders can be read", async () => {
  await writePrivateFile("catalog-backup/content.json", new Blob(["{}"]));
  for (const url of ["/catalog-files/../catalog-backup/content.json", "/catalog-files/products/../../warranty/claim/video.mp4", "/catalog-files/content.json", "/catalog-files/products/demo/missing.png", "/catalog-files/products/demo/.hidden.png"]) {
    const response = await catalogFileResponse(new Request("https://example.test/catalog-files/x"), { params: Promise.resolve({ path: url.replace("/catalog-files/", "").split("/") }) });
    assert.equal(response.status, 404, url);
    assert.equal(await response.text(), "Not found");
  }
});
