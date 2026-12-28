// Synthetic release for tests: invented content only.

import { existsSync, lstatSync, readlinkSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import sharp from "sharp";
import { LANDING, landingImages } from "../core/landing";
import type { Category, ContentNode, Release, SiteRecord } from "../core/types";
import { sha256Hex } from "../lib/hash";
import { atomicWrite, createPrivateDir } from "../lib/io";

const SOURCE = "https://gascompsuperlock.com";
const IMAGE_SOURCE = `${SOURCE}/wp-content/uploads/fixture-image.png`;
/** Marketplace link of the external fixture product. */
export const SHOPEE_URL = "https://shopee.co.id/product/780929103/1000000001";
/** The owner's data directory, whatever the configured one is. */
const REAL_DATA_DIR = resolve(import.meta.dirname, "../../.data/main-site");

const p = (text: string): ContentNode => ({ tag: "p", children: [{ text }] });
const h2 = (text: string): ContentNode => ({ tag: "h2", children: [{ text }] });
const sentence = (topic: string): string =>
  `Ini adalah contoh teks untuk ${topic}. Isi ini dibuat khusus untuk pengujian dan tidak berasal dari situs asli.`;

type Fields = Partial<SiteRecord> & Pick<SiteRecord, "id" | "kind" | "path" | "title">;

/** Defaults first, then `fields` (existing keys keep their position), then the slug. */
const record = (fields: Fields): SiteRecord => ({
  date: null,
  modified: null,
  excerpt: "",
  nodes: [],
  forms: [],
  removed: {},
  images: [],
  categories: [],
  ...fields,
  slug: fields.path.split("/").filter(Boolean).at(-1) ?? "beranda",
});

const page = (id: number, path: string, title: string, extra: Partial<SiteRecord> = {}): SiteRecord =>
  record({
    id,
    kind: "page",
    path,
    title,
    excerpt: `Ringkasan halaman ${title}.`,
    nodes: [h2(`Tentang ${title}`), p(sentence(title))],
    ...extra,
  });

export type Fixture = {
  release: Release;
  /** Media files by filename. */
  media: Record<string, Buffer>;
};

export async function buildFixture(): Promise<Fixture> {
  // A small solid-colour image stands in for every picture.
  const placeholder = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 30, g: 120, b: 200 } },
  }).webp({ quality: 80 }).toBuffer();
  const hash = sha256Hex(placeholder);
  const image = { src: IMAGE_SOURCE, alt: "Gambar contoh pengujian" };

  const category = (id: number, name: string, path: string): Category => ({ id, name, path });
  const regulator = category(11, "Kategori Regulator", "/product-category/regulator/");
  const aksesoris = category(12, "Kategori Aksesoris", "/product-category/aksesoris/");
  const selang = category(13, "Kategori Selang", "/product-category/aksesoris/selang/");
  const superlock = category(14, "Kategori Superlock", "/product-category/superlock/");
  const berita = category(21, "Kabar Contoh", "/category/kabar-contoh/");
  const tips = category(22, "Tips Contoh", "/category/tips-contoh/");
  const required = (name: string, type: string) => ({ name, type, required: true });

  const records: SiteRecord[] = [
    page(1, "/", "Beranda Contoh"),
    page(2, "/about-us/", "Tentang Kami Contoh"),
    page(3, "/kontak/", "Kontak Contoh", {
      forms: [{ fields: [required("nama", "text"), required("pesan", "textarea")] }],
    }),
    page(4, "/join-reseller/", "Gabung Reseller Contoh", { forms: [{ fields: [required("nama", "text")] }] }),
    page(5, "/privacy-policy-2/", "Kebijakan Privasi Contoh"),
    page(6, "/product/", "Katalog Produk Contoh"),
    page(7, "/blog/", "Blog Contoh"),
    page(8, "/panduan-instalasi/", "Panduan Instalasi Contoh"),
  ];

  for (let n = 1; n <= 14; n++) {
    const external = n === 1;
    const purchasable = n === 2;
    const categories = n <= 8 ? [regulator] : n <= 11 ? [aksesoris] : [aksesoris, selang];
    if (n === 4) categories.push(superlock);
    records.push(record({
      id: 100 + n,
      kind: "product",
      path: n === 4 ? LANDING.home.featured.productPath : `/produk/produk-contoh-${n}/`,
      title: `Produk Contoh ${n}`,
      excerpt: `Ringkasan produk contoh nomor ${n}.`,
      nodes: [h2(`Spesifikasi produk ${n}`), p(sentence(`produk nomor ${n}`))],
      shortNodes: [p(`Deskripsi singkat produk contoh nomor ${n}.`)],
      images: n <= 2 || n === 4 ? [image] : [],
      categories,
      productType: external ? "external" : "simple",
      purchasable: external || purchasable,
      inStock: true,
      price: purchasable ? { amount: 150000, regular: 175000, currency: "IDR" } : null,
      purchaseUrl: external ? SHOPEE_URL : null,
    }));
  }

  for (let n = 1; n <= 13; n++) {
    const day = String(n).padStart(2, "0");
    records.push(record({
      id: 200 + n,
      kind: "post",
      path: `/artikel-contoh-${n}/`,
      title: `Artikel Contoh ${n}`,
      date: `2026-03-${day}T08:00:00Z`,
      modified: `2026-03-${day}T09:00:00Z`,
      excerpt: `Ringkasan artikel contoh nomor ${n}.`,
      nodes: [p(sentence(`artikel nomor ${n}`))],
      images: n === 13 ? [image] : [],
      categories: [n % 2 === 0 ? berita : tips],
    }));
  }

  records.push(record({
    id: 301,
    kind: "guide",
    path: "/panduan/panduan-contoh/",
    title: "Panduan Contoh Pemasangan",
    date: "2026-02-01T08:00:00Z",
    modified: "2026-02-01T09:00:00Z",
    excerpt: "Langkah pemasangan contoh.",
    nodes: [h2("Langkah pemasangan"), p(sentence("panduan pemasangan"))],
    images: [image],
  }));

  const target = `/main-media/${hash}.webp`;
  const media: Record<string, string> = { [IMAGE_SOURCE]: target };
  for (const url of landingImages()) {
    // One section stays without a local image to exercise its text-only fallback.
    if (url !== `${SOURCE}/wp-content/uploads/2025/09/image-69.png`) media[url] = target;
  }
  const release: Release = {
    version: 2,
    approved: true,
    source: SOURCE,
    builtAt: "2026-11-17T00:00:00.000Z",
    approval: { reviewDigest: `${"0".repeat(63)}1`, approvedAt: "2026-11-17T00:00:00.000Z" },
    records,
    retired: ["/spam-contoh/"],
    redirects: { "/artikel-lama/": "/artikel-contoh-1/" },
    media,
  };
  return { release, media: { [`${hash}.webp`]: placeholder } };
}

/** The path with symlinks resolved as far as it exists, dangling ones included. */
function canonical(path: string): string {
  if (existsSync(path)) return realpathSync.native(path);
  if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
    return canonical(resolve(dirname(path), readlinkSync(path)));
  const parent = dirname(path);
  return parent === path ? path : join(canonical(parent), basename(path));
}

const identity = (path: string): string | null => {
  const stat = statSync(path, { throwIfNoEntry: false });
  return stat ? `${stat.dev}:${stat.ino}` : null;
};

/** Whether `path` is `directory` or lies below it, by name or as the same file on disk. */
function isWithin(path: string, directory: string): boolean {
  // Names are compared without case because the default macOS file system ignores it.
  const fold = (value: string) => `${value.normalize("NFC").toLowerCase().replace(/\/+$/, "")}${sep}`;
  if (fold(path).startsWith(fold(directory))) return true;
  const wanted = identity(directory);
  for (let current = path; wanted !== null; current = dirname(current)) {
    if (identity(current) === wanted) return true;
    if (dirname(current) === current) break;
  }
  return false;
}

/**
 * The output directory must be absolute and must not be, contain or lie inside the configured
 * data directory or the real one. Returns the resolved directory.
 */
export function checkTarget(out: string, protectedDir: string): string {
  if (!out || !isAbsolute(out)) throw new Error("--out must be an absolute directory");
  // `link/..` means different directories to this check and to the file system.
  if (out.split(sep).includes("..")) throw new Error("--out must not contain ..");
  const target = resolve(out);
  for (const directory of [protectedDir, REAL_DATA_DIR]) {
    const blocked = canonical(resolve(directory));
    // `media` is checked too, because it may be a link into the blocked directory.
    const inside = [target, join(target, "media")].some((path) => isWithin(canonical(path), blocked));
    if (inside || isWithin(blocked, canonical(target))) throw new Error(`Refusing to write into ${directory}`);
  }
  return target;
}

/** Write `release.json` and `media/` into `out`. */
export async function writeFixture(out: string, replace: boolean, protectedDir: string) {
  const target = checkTarget(out, protectedDir);
  if (existsSync(join(target, "release.json")) && !replace)
    throw new Error("Target already contains release.json; pass --replace");
  const { release, media } = await buildFixture();
  createPrivateDir(join(target, "media"));
  for (const [file, bytes] of Object.entries(media)) atomicWrite(join(target, "media", file), bytes);
  atomicWrite(join(target, "release.json"), `${JSON.stringify(release, null, 2)}\n`);
  return { target: out, records: release.records.length };
}
