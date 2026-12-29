import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAppModules } from "../../../shared/lib/test-modules.mjs";

const hooks = resolveAppModules();
const { uploadProductImages } = await import("./upload-product-images.ts");
const { requestContentSave } = await import("./save-request.ts");
hooks.deregister();
const image = { id: "photo", name: "photo.png", alt: "Product", isPrimary: true, dataUrl: "data:image/png;base64,AQID" };
const product = { id: "new", slug: "new", sku: "NEW", name: "New", model: "", description: "", tone: "orange", published: false, archived: false, everPublished: false, images: [image], variations: [], videos: [], issues: [], faqs: [] };
const content = { products: [product], whatsappNumber: "123", supportHours: "Monday" };
const stored = { publicUrl: "/catalog-files/products/new/photo.png", storagePath: "products/new/photo.png" };

test("photos upload as binary before Save and completed uploads survive an interrupted Save", async () => {
  let uploads = 0;
  const cache = new Map();
  const upload = async (endpoint, file, productId) => {
    uploads++;
    assert.equal(endpoint, "/admin/images/upload");
    assert.equal(productId, "new");
    assert.equal(file.type, "image/png");
    assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [1, 2, 3]);
    return stored;
  };
  const prepared = await uploadProductImages(content, cache, upload);
  assert.equal(prepared.products[0].images[0].dataUrl, undefined);
  assert.equal(prepared.products[0].images[0].url, stored.publicUrl);
  assert.equal(content.products[0].images[0].dataUrl, image.dataUrl);
  const edited = { ...content, products: [{ ...product, images: [{ ...image, alt: "Updated description" }] }] };
  const retried = await uploadProductImages(edited, cache, upload);
  assert.equal(retried.products[0].images[0].alt, "Updated description");
  assert.equal(uploads, 1);
  await uploadProductImages({ ...content, products: [] }, cache, upload);
  assert.equal(cache.size, 0);
});

test("failed photo transfers are not cached and changing image bytes triggers a new upload", async () => {
  const cache = new Map();
  let calls = 0;
  const upload = async () => { calls++; return stored; };
  await assert.rejects(() => uploadProductImages(content, cache, async () => { throw new Error("Disconnected"); }), /Disconnected/);
  assert.equal(cache.size, 0);
  await uploadProductImages(content, cache, upload);
  await uploadProductImages({ ...content, products: [{ ...product, images: [{ ...image, dataUrl: "data:image/png;base64,BAUG" }] }] }, cache, upload);
  assert.equal(calls, 2);
});

test("a refused photo stops before catalog persistence and preserves original image data", async () => {
  const calls = [];
  const result = await requestContentSave(content, async (url) => { calls.push(url); return Response.json({}); }, undefined, new Map(), async () => { throw new Error("Your session expired."); });
  assert.deepEqual(calls, []);
  assert.equal(result.success, false);
  assert.match(result.error, /Image upload failed.*session expired/);
  assert.equal(content.products[0].images[0].dataUrl, image.dataUrl);
});

test("Save posts image metadata only and reuses the uploaded file after a failed catalog request", async () => {
  let uploads = 0;
  let saves = 0;
  const upload = async () => { uploads++; return stored; };
  const baseline = { ...content, products: [] };
  const cache = new Map();
  const send = async (_url, init) => {
    if (init.method === "GET") return Response.json({ success: true, content: baseline });
    saves++;
    const body = JSON.parse(init.body);
    assert.equal(body.mode, "changes");
    assert.ok(!init.body.includes("data:image"));
    assert.equal(body.products[0].images[0].storagePath, stored.storagePath);
    if (saves === 1) throw new TypeError("Failed to fetch");
    return Response.json({ success: true, mode: "changes", content: { ...content, products: body.products } });
  };
  assert.equal((await requestContentSave(content, send, baseline, cache, upload)).success, false);
  assert.equal((await requestContentSave(content, send, baseline, cache, upload)).success, true);
  assert.equal(uploads, 1);
  assert.equal(saves, 2);
});

test("a photo that the server has removed meanwhile is sent again on the next Save", async () => {
  let uploads = 0;
  const cache = new Map();
  const upload = async () => { uploads++; return stored; };
  const refuse = (extra) => async () => Response.json({ success: false, error: "Refused", ...extra }, { status: 422 });
  await requestContentSave(content, refuse(), undefined, cache, upload);
  await requestContentSave(content, refuse({ uploadsMissing: true }), undefined, cache, upload);
  assert.equal(uploads, 1);
  await requestContentSave(content, refuse(), undefined, cache, upload);
  assert.equal(uploads, 2);
});
