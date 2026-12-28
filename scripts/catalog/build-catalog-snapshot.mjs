// Builds the bundled public catalog from a private database backup.
// Only published products and archived products that were once published are included.
// An optional register directory holds a later product list (register.json and images/). It decides
// each product's name, SKU and status, fills empty descriptions, and adds public products that the
// backup does not have yet. An archived entry with everPublished keeps a printed QR address open.
// Usage: node scripts/catalog/build-catalog-snapshot.mjs <backup-directory> [--register=<directory>] [--write]
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mapProduct } from "../../src/features/catalog/model/product-mappers.ts";

const PUBLIC_BUCKETS = new Set(["product-images", "product-videos"]);
const STORAGE_URL = /^https:\/\/[^/]+\/storage\/v1\/object\/public\/([a-z-]+)\/([^?#]+)$/;
const SAFE_PATH = /^[\w-]+(?:\/[\w-]+)*\.[a-z0-9]+$/i;
export const MEDIA_PREFIX = "/catalog-media";

const RECOVERED_FOLDER = "product-images/recovered";
const SAFE_NAME = /^[\w-]+\.[a-z0-9]+$/i;

export function applyRegister(rows, register) {
  const known = new Set(rows.products.map((row) => row.slug));
  const entries = new Map(register.map((item) => [item.slug, item]));
  const missing = rows.products.filter((row) => !entries.has(row.slug)).map((row) => row.slug);
  if (missing.length) throw new Error(`The register has no entry for ${missing.join(", ")}.`);
  // An archived product that only the register knows must say that it was public before.
  const added = register.filter((item) => !known.has(item.slug) && (item.status === "published" || (item.status === "archived" && item.everPublished === true)));
  const images = added.filter((item) => item.image);
  if (images.some((item) => !SAFE_NAME.test(item.image))) throw new Error("A register image name is not safe.");
  return {
    ...rows,
    products: [
      ...rows.products.map((row) => {
        const { status, name, sku, model, description } = entries.get(row.slug);
        return { ...row, status, name: name || row.name, sku: sku || row.sku, model: row.model || model, description: row.description || description, 
          // The admin can archive only a product that was published, so draft to archived means it was public.
          ever_published: row.ever_published || status === "published" || (row.status === "draft" && status === "archived") };
      }),
      ...added.map((item) => ({
        id: `recovered-${item.slug}`, slug: item.slug, sku: item.sku, name: item.name, model: item.model, description: item.description,
        status: item.status, ever_published: true, created_at: "9999",
      })),
    ],
    product_images: [
      ...rows.product_images,
      ...images.map((item) => ({
        id: `recovered-image-${item.slug}`, product_id: `recovered-${item.slug}`, name: item.image, alt: `Foto ${item.name}`,
        public_url: `${MEDIA_PREFIX}/${RECOVERED_FOLDER}/${item.image}`, position: 0, is_primary: true,
      })),
    ],
  };
}

export function createSnapshot(rows, manifest) {
  const files = new Map(manifest.filter((item) => PUBLIC_BUCKETS.has(item.bucket)).map((item) => [`${item.bucket}/${item.path}`, item]));
  const used = new Map();
  const localUrl = (value) => {
    const match = STORAGE_URL.exec(value ?? "");
    if (!match) return value;
    const key = `${match[1]}/${decodeURIComponent(match[2])}`;
    const file = files.get(key);
    if (!file || !SAFE_PATH.test(key)) throw new Error(`The backup has no public file for ${key}.`);
    used.set(key, file);
    return `${MEDIA_PREFIX}/${key}`;
  };
  const settings = rows.site_settings[0];
  if (!settings?.whatsapp_number || !settings?.support_hours) throw new Error("The backup has no contact settings.");

  const products = rows.products
    .filter((row) => row.status === "published" || (row.status === "archived" && row.ever_published === true))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((row) => {
      const product = mapProduct(row, rows.product_variations, rows.product_images, rows.tutorial_videos, rows.product_issues, rows.faq_items);
      return {
        ...product,
        images: product.images.map((image) => ({ ...image, storagePath: undefined, url: localUrl(image.url) })),
        videos: product.videos.map((video) => ({
          ...video,
          storagePath: undefined,
          thumbnailStoragePath: undefined,
          youtubeUrl: localUrl(video.youtubeUrl),
          videoUrl: localUrl(video.videoUrl),
          thumbnailUrl: localUrl(video.thumbnailUrl),
        })),
      };
    });
  const content = JSON.parse(JSON.stringify({ whatsappNumber: settings.whatsapp_number, supportHours: settings.support_hours, products }));
  if (JSON.stringify(content).includes("supabase.co")) throw new Error("A storage URL was not converted.");
  return { content, files: used };
}

async function main() {
  const [backup, ...flags] = process.argv.slice(2);
  if (!backup) throw new Error("Pass the backup directory.");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  let { rows } = JSON.parse(await readFile(path.join(backup, "after.json"), "utf8")).rows[0];
  const registerFolder = flags.find((flag) => flag.startsWith("--register="))?.slice("--register=".length);
  const register = registerFolder ? JSON.parse(await readFile(path.join(registerFolder, "register.json"), "utf8")) : [];
  if (registerFolder) rows = applyRegister(rows, register);
  const parsed = JSON.parse(await readFile(path.join(backup, "storage-manifest.json"), "utf8"));
  const manifest = Array.isArray(parsed) ? parsed : Object.values(parsed).find(Array.isArray);
  const { content, files } = createSnapshot(rows, manifest);

  for (const [key, file] of files) {
    const bytes = await readFile(path.join(backup, "storage", file.id));
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) throw new Error(`Checksum mismatch for ${key}.`);
  }
  const publicSlugs = new Set(content.products.map((product) => product.slug));
  const recovered = register.filter((item) => item.image && publicSlugs.has(item.slug));
  for (const item of recovered) {
    const bytes = await readFile(path.join(registerFolder, "images", item.image));
    if (createHash("sha256").update(bytes).digest("hex") !== item.imageSha256) throw new Error(`Checksum mismatch for ${item.image}.`);
  }
  if (flags.includes("--write")) {
    const media = path.join(root, "public", MEDIA_PREFIX);
    await rm(media, { recursive: true, force: true });
    for (const [key, file] of files) {
      const target = path.join(media, key);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(path.join(backup, "storage", file.id), target);
    }
    if (recovered.length) await mkdir(path.join(media, RECOVERED_FOLDER), { recursive: true });
    for (const item of recovered) await copyFile(path.join(registerFolder, "images", item.image), path.join(media, RECOVERED_FOLDER, item.image));
    const data = path.join(root, "src/features/catalog/data");
    await mkdir(data, { recursive: true });
    await writeFile(path.join(data, "catalog-snapshot.json"), `${JSON.stringify(content, null, 2)}\n`);
  }
  const published = content.products.filter((product) => product.published).length;
  console.log(JSON.stringify({
    written: flags.includes("--write"), products: content.products.length, published, archived: content.products.length - published,
    images: content.products.flatMap((product) => product.images).length, videos: content.products.flatMap((product) => product.videos).length,
    faqs: content.products.flatMap((product) => product.faqs).length, issues: content.products.flatMap((product) => product.issues).length,
    withoutImage: content.products.filter((product) => product.published && !product.images.length).length, recoveredImages: recovered.length,
    files: files.size, megabytes: Math.round([...files.values()].reduce((sum, file) => sum + file.size, 0) / 1e5) / 10,
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
