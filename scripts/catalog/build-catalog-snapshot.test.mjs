import assert from "node:assert/strict";
import { test } from "node:test";
import { applyRegister, createSnapshot } from "./build-catalog-snapshot.mjs";

const origin = "https://example.supabase.co/storage/v1/object/public";
const product = (id, status, everPublished) => ({ id, slug: id, sku: id, name: id, status, ever_published: everPublished, created_at: "2026-09-01T00:00:00Z" });
const rows = (overrides = {}) => ({
  site_settings: [{ whatsapp_number: "620000000000", support_hours: "Daily" }],
  products: [product("live", "published", true), product("old", "archived", true), product("draft", "draft", false), product("hidden", "archived", false)],
  product_variations: [], product_issues: [], faq_items: [],
  product_images: [{ id: "image", product_id: "live", name: "photo", public_url: `${origin}/product-images/products/live/photo.webp`, storage_path: "products/live/photo.webp", position: 0 }],
  tutorial_videos: [
    { id: "file", product_id: "live", title: "File", youtube_url: `${origin}/product-videos/products/live/guide.mp4`, position: 0 },
    { id: "link", product_id: "old", title: "Link", youtube_url: "https://youtu.be/dQw4w9WgXcQ", position: 0 },
  ],
  warranty_tickets: [{ ticket_id: "PRIVATE-TICKET", customer_name: "PRIVATE-NAME" }],
  ...overrides,
});
const manifest = [
  { bucket: "product-images", path: "products/live/photo.webp", id: "1", size: 1, sha256: "a" },
  { bucket: "product-videos", path: "products/live/guide.mp4", id: "2", size: 1, sha256: "b" },
  { bucket: "warranty-evidence", path: "PRIVATE/evidence.mp4", id: "3", size: 1, sha256: "c" },
];

test("only products that the public could already open are included", () => {
  const { content } = createSnapshot(rows(), manifest);
  assert.deepEqual(content.products.map((item) => item.id), ["live", "old"]);
  assert.equal(content.whatsappNumber, "620000000000");
});

test("stored media becomes local while external video links stay unchanged", () => {
  const { content, files } = createSnapshot(rows(), manifest);
  const [live, old] = content.products;
  assert.equal(live.images[0].url, "/catalog-media/product-images/products/live/photo.webp");
  assert.equal(live.videos[0].videoUrl, "/catalog-media/product-videos/products/live/guide.mp4");
  assert.equal(old.videos[0].videoUrl, "https://youtu.be/dQw4w9WgXcQ");
  assert.deepEqual([...files.keys()].sort(), ["product-images/products/live/photo.webp", "product-videos/products/live/guide.mp4"]);
  assert.doesNotMatch(JSON.stringify(content), /supabase|storagePath/i);
});

test("warranty data never reaches the public snapshot", () => {
  const { content, files } = createSnapshot(rows(), manifest);
  assert.doesNotMatch(JSON.stringify(content), /PRIVATE/);
  assert.equal([...files.values()].some((file) => file.bucket === "warranty-evidence"), false);
});

test("missing media and missing contact settings stop the build", () => {
  assert.throws(() => createSnapshot(rows(), manifest.slice(1)), /no public file/);
  assert.throws(() => createSnapshot(rows({ site_settings: [] }), manifest), /contact settings/);
});

const register = [
  { slug: "live", status: "published" }, { slug: "old", name: "Renamed", description: "Filled", status: "published" }, { slug: "draft", status: "draft" }, { slug: "hidden", status: "archived" },
  { slug: "new", sku: "NEW", name: "New", model: "", description: "", status: "published", image: "new.webp" },
  { slug: "plain", sku: "PLAIN", name: "Plain", model: "", description: "", status: "published" },
  { slug: "printed", sku: "NEW", name: "New", status: "archived", everPublished: true },
  { slug: "never-public", sku: "HIDDEN", name: "Hidden", status: "archived" },
  { slug: "later", sku: "LATER", name: "Later", status: "draft" },
];

test("a later register republishes products and adds the ones the backup lacks", () => {
  const { content } = createSnapshot(applyRegister(rows(), register), manifest);
  assert.deepEqual(content.products.map((item) => [item.slug, item.published]), [["live", true], ["old", true], ["new", true], ["plain", true], ["printed", false]]);
  assert.equal(content.products[1].description, "Filled");
  assert.equal(content.products[4].archived, true);
  assert.equal(content.products[1].videos.length, 1);
  assert.deepEqual([content.products[0].name, content.products[1].name], ["live", "Renamed"]);
  assert.equal(content.products[2].images[0].url, "/catalog-media/product-images/recovered/new.webp");
  assert.deepEqual(content.products[3].images, []);
});

test("a register that misses a backup product or has an unsafe image name is rejected", () => {
  assert.throws(() => applyRegister(rows(), register.slice(1)), /no entry for live/);
  assert.throws(() => applyRegister(rows(), register.map((item) => (item.image ? { ...item, image: "../x.webp" } : item))), /not safe/);
});

test("a backup draft that was published and archived later keeps its address", () => {
  const { content } = createSnapshot(applyRegister(rows(), register.map((item) => (item.slug === "draft" ? { ...item, status: "archived" } : item))), manifest);
  assert.equal(content.products.find((item) => item.slug === "draft")?.archived, true);
  assert.equal(content.products.some((item) => item.slug === "hidden"), false);
});
