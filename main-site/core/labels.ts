import type { Language } from "./types";

const LABELS = new Map<string, readonly [id: string, en: string]>([
  ["/", ["Beranda", "Home"]],
  ["/product/", ["Produk Gascomp", "Gascomp Products"]],
  ["/kontak/", ["Hubungi Kami", "Contact Us"]],
  ["/join-reseller/", ["Menjadi Reseller", "Become a Reseller"]],
  ["/about-us/", ["Tentang Kami", "About Us"]],
  ["/blog/", ["Artikel Blog", "Blog Articles"]],
  ["/panduan-instalasi/", ["Edukasi dan Panduan", "Learning and Guides"]],
  ["/privacy-policy-2/", ["Kebijakan Privasi", "Privacy Policy"]],
  ["/data-deletion/", ["Penghapusan Data", "Data Deletion"]],
]);

/** Fixed label of a path, or `fallback`. */
export const pageTitle = (path: string, language: Language, fallback = "Gascomp"): string =>
  LABELS.get(path)?.[language === "id" ? 0 : 1] ?? fallback;
