// Section content for the landing pages (home, about, reseller, contact and the catalogue header).
//
// The imported page bodies are flat node lists, so their layout cannot be rebuilt from the
// release records. Each section is composed in code instead, and every piece of imported copy
// names the snapshot node it was taken from. Release preparation refuses to publish when a text
// no longer matches its source, so nothing here can drift from the reviewed import.
//
// Left out on purpose: placeholder cards and FAQ answers, the copied service-centre addresses,
// the countdown and promotional prices, the marketplace logos, the newsletter, the testimonials
// and the stock photographs that show other companies.
//
// This module holds no private data.

import type { ContentNode, SiteRecord } from "./types";

/** Where a text was taken from: [page path, node index], or the WordPress layout plugin. */
export type Source = readonly [path: string, node: number] | "layout";
export type LandingText = { text: string; source: Source };
export type LandingImage = { src: string; alt: string; width: number; height: number };

const UPLOADS = "https://gascompsuperlock.com/wp-content/uploads/";

// Imported copy: `source` is [page path, node index] in snapshot.json.
const copy = (text: string, path: string, node: number): LandingText => ({ text, source: [path, node] });
// Copy that lives in the WordPress layout plugin and not in any exported record.
const layoutCopy = (text: string): LandingText => ({ text, source: "layout" });
// Width and height are the source dimensions, so the page reserves the right space and never
// stretches a small source far past its own size.
const image = (file: string, alt: string, width: number, height: number): LandingImage =>
  ({ src: UPLOADS + file, alt, width, height });

const HOME = "/";
const ABOUT = "/about-us/";
const RESELLER = "/join-reseller/";
const CONTACT = "/kontak/";
const CATALOG = "/product/";

const regulator = image(
  "2025/09/Object-Hero-Section.png",
  "Regulator gas Gascomp Superlock GRS-01 Pro dengan meteran tekanan",
  505,
  411,
);
const reviews = image(
  "2023/08/04-750.webp",
  "Pelanggan membaca ulasan regulator Gascomp di ponsel",
  750,
  750,
);
const difference = (path: string, title: number, body: number) => ({
  title: copy("Rasakan Bedanya!", path, title),
  body: copy(
    "Dengan fitur adjuster tekanan gas yang revolusioner, Anda memiliki kendali penuh atas aliran gas sesuai kebutuhan Anda. Ditenagai oleh teknologi terbaru dan diuji sesuai standar ketat, regulator gas ini memberikan keamanan dan performa tanpa kompromi. Tambahkan GRS-01 PRO ke dalam lingkungan Anda dan rasakan perbedaan yang sesungguhnya dalam pengaturan gas.",
    path,
    body,
  ),
  image: reviews,
});

export const LANDING = {
  home: {
    hero: {
      title: copy("Pilihan Tepat untuk Peralatan Gas Bersertifikat", HOME, 9),
      body: copy(
        "Dukung aktivitas rumah tangga dan bisnis Anda dengan produk gas terpercaya, bersertifikat SNI, dan layanan purna jual terbaik.",
        HOME,
        15,
      ),
      image: regulator,
    },
    about: {
      title: copy("Membawa Revolusi dalam Regulator Gas untuk Anda", ABOUT, 7),
      body: copy(
        "Kami dengan bangga memperkenalkan GASCOMP SUPERLOCK, produk regulator gas revolusioner yang telah hadir untuk memberikan solusi terbaik bagi Anda.",
        ABOUT,
        13,
      ),
    },
    featured: {
      // The product record supplies the picture and the link; the section is hidden without it.
      productPath: "/produk/gascomp-regulator-gas-superlock-anti-bocor-grs-01-pro/",
      name: [
        copy("Gascomp", HOME, 215),
        copy("Superlock", HOME, 221),
        copy("GRS-01 Pro", HOME, 227),
      ],
      body: copy(
        "Hadapi Masa Depan dengan GRS-01 PRO: Regulator Gas Terbaru dengan Fitur Adjuster Tekanan Gas yang Revolusioner!",
        HOME,
        233,
      ),
    },
    difference: difference(HOME, 282, 288),
  },
  about: {
    hero: {
      title: copy("Membawa Revolusi dalam Regulator Gas untuk Anda", ABOUT, 7),
      body: copy(
        "Kami dengan bangga memperkenalkan GASCOMP SUPERLOCK, produk regulator gas revolusioner yang telah hadir untuk memberikan solusi terbaik bagi Anda.",
        ABOUT,
        13,
      ),
    },
    // The four city cards on the old page repeat one address, so the section links to the
    // real directory instead.
    service: {
      title: copy("Services Center", ABOUT, 107),
      body: copy("Temukan service center kami di kota-kota berikut ini", ABOUT, 108),
    },
    difference: difference(ABOUT, 288, 294),
  },
  reseller: {
    hero: {
      title: copy("Dibantu Sampai Laku", RESELLER, 9),
      body: copy(
        "Bergabunglah dengan jaringan reseller dan distributor kami untuk regulator gas LPG terbaik di pasaran.",
        RESELLER,
        15,
      ),
      image: reviews,
    },
    benefits: {
      title: copy("Sekarang Waktu yang Tepat Jadi Juragan GASCOMP!", RESELLER, 75),
      items: [
        copy("Modal Ringan", RESELLER, 83),
        copy("Banyak Bonus Reward", RESELLER, 83),
        copy("Brand Regulator Gascomp terus bertumbuh", RESELLER, 83),
        copy("Berjualan sambil menebar manfaat", RESELLER, 83),
        copy("Menjadi SOLUSI bagi banyak orang", RESELLER, 83),
        copy("Jaminan Langsung Bisa Berjualan", RESELLER, 83),
        copy("Dibimbing Hingga Mahir Berjualan", RESELLER, 83),
        copy("Memperluas Jaringan dan Relasi", RESELLER, 91),
        copy("Bersosialisasi Lebih Mudah", RESELLER, 91),
        copy("Layanan Service Center Tersedia di Seluruh Indonesia", RESELLER, 91),
        copy("Inovasi Produk dengan Kualitas Terbaik", RESELLER, 91),
        copy("Garansi Produk 12 Bulan", RESELLER, 91),
        copy("Produk Terbaik untuk Memulai Bisnis", RESELLER, 91),
        copy("Dijamin Lebih Menguntungkan", RESELLER, 91),
      ],
      image: image(
        "2025/09/image-69.png",
        "Reseller memeriksa pesanan Gascomp di ponsel",
        247,
        351,
      ),
    },
    perks: {
      title: [
        copy("Jadi Reseller", RESELLER, 288),
        copy("Sekarang dan Nikmati Keuntungan Menarik", RESELLER, 300),
      ],
      body: copy(
        "Dapatkan berbagai fasilitas seperti diskon besar, garansi produk 1 tahun, hingga mentoring tiap pekan—semuanya untuk mendukung perjalanan bisnis Anda!",
        RESELLER,
        308,
      ),
      items: [
        copy("Diskon", RESELLER, 317),
        copy("Min Order 15 Koli", RESELLER, 325),
        copy("Marketing Kit", RESELLER, 333),
        copy("Garansi 1 Tahun", RESELLER, 341),
        copy("Mentoring Pekan", RESELLER, 349),
        copy("Cashback", RESELLER, 357),
      ],
    },
  },
  contact: {
    hero: {
      title: copy("Ayo Terhubung dengan Kami", CONTACT, 7),
      body: copy(
        "Jangan ragu untuk menghubungi kami kapan saja. Kami senang mendengar dari Anda!",
        CONTACT,
        13,
      ),
      image: image(
        "2025/09/image-71.png",
        "Petugas layanan pelanggan dengan headset",
        307,
        368,
      ),
    },
    address: copy(
      "Jl. Parang Tritis Raya No. 1-AF, Ancol, Pademangan, Jakarta Utara, DKI Jakarta, 14430",
      CONTACT,
      61,
    ),
    emails: [
      copy("contact@gascompsuperlock.com", CONTACT, 70),
      copy("marketing@gascompsuperlock.com", CONTACT, 76),
    ],
    // The old page links this number to WhatsApp.
    phone: copy("+6285283841315", CONTACT, 84),
  },
  catalog: {
    hero: {
      title: copy("Temukan Regulator & Aksesoris Gas Terbaik dari Gascomp", CATALOG, 8),
      body: copy(
        "Berbagai kategori produk untuk kebutuhan rumah tangga & bisnis",
        CATALOG,
        14,
      ),
      image: regulator,
    },
    reseller: {
      title: copy("Ingin Menjadi Reseller Gascomp?", CATALOG, 22),
    },
  },
  footer: {
    tagline: layoutCopy(
      "Regulator gas revolusioner dengan teknologi terkini untuk keamanan, keandalan, dan kenyamanan maksimal.",
    ),
  },
};

function walk(value: unknown, visit: (item: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
  } else if (value && typeof value === "object") {
    visit(value as Record<string, unknown>);
    for (const item of Object.values(value)) walk(item, visit);
  }
}

const flatten = (node: ContentNode): string =>
  typeof node.text === "string" ? node.text : (node.children ?? []).map(flatten).join(" ");
const squeeze = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Every remote image the landing sections show, for the release media mirror. */
export function landingImages(content: unknown = LANDING): string[] {
  const sources = new Set<string>();
  walk(content, (item) => {
    if (typeof item.src === "string") sources.add(item.src);
  });
  return [...sources];
}

export type SourceMismatch = { text: string; path: string; node: number };

/**
 * Imported copy whose text is not found in the page node it names. Layout copy has no record to
 * compare with and is skipped. An empty result means the content matches the snapshot.
 */
export function landingSourceMismatches(
  records: readonly SiteRecord[],
  content: unknown = LANDING,
): SourceMismatch[] {
  const pages = new Map(records.filter((r) => r.kind === "page").map((r) => [r.path, r]));
  const mismatches: SourceMismatch[] = [];
  walk(content, (item) => {
    if (typeof item.text !== "string" || !Array.isArray(item.source)) return;
    const [path, index] = item.source as [string, number];
    const node = pages.get(path)?.nodes[index];
    if (!node || !squeeze(flatten(node)).includes(squeeze(item.text)))
      mismatches.push({ text: item.text, path, node: index });
  });
  return mismatches;
}
