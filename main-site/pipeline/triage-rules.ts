// Rules that propose keep/drop decisions for a snapshot. Pure: no I/O. Every decision records
// the rule and the signals that produced it.

import { recordDigest, recordKey } from "./digest";

/** A record as stored in the snapshot; fields are read defensively. */
export type Entry = Record<string, unknown>;

export type Verdict = {
  action: "keep" | "drop" | "needs-agent";
  rule: string;
  reason: string;
  signals: string[];
  redirectTo?: string;
};

export type Decision = { key: string; digest: string } & Verdict;

export type Pending = {
  key: string;
  digest: string;
  kind: unknown;
  path: unknown;
  title: unknown;
  rule: string;
  reason: string;
  signals: string[];
  excerpt: string;
};

const HOME = "/";
const GUIDE_INDEX = "/panduan-instalasi/";
const BLOG_INDEX = "/blog/";
const DUPLICATE_PAGES = new Map<unknown, string>([
  ["/produk/", "/product/"],
  ["/tentang-kami/", "/about-us/"],
  ["/hubungi-kami/", "/kontak/"],
  ["/join-gascomp/", "/join-reseller/"],
]);
const EXTERNAL_FLOW_PAGES = new Set<unknown>(["/dll/"]);

const SPAM_BODY_HITS = 3;
const SPAM_BODY_DENSITY = 0.01;
const NON_LATIN_RATIO = 0.2;
const STOP_WORD_MIN_WORDS = 40;
const STOP_WORD_ID_EN_MAX = 0.06;
const STOP_WORD_OTHER_MIN = 0.1;
const PLACEHOLDER_MIN_CHARS = 200;
const THIN_CHARS = 600;
const EXCERPT_CHARS = 600;

const SPAM_TERMS = [
  // Indonesian
  "judi", "judi online", "togel", "slot gacor", "slot online", "situs slot",
  "slot88", "slot demo", "mesin slot", "judi slot", "taruhan", "kasino",
  "sabung ayam", "bokep", "video viral", "link viral", "viral telegram",
  "grup telegram", "channel telegram", "trading forex", "trading kripto",
  // English
  "casino", "online casino", "roulette", "online slots", "slot machine",
  "slot machines", "betting", "sportsbook", "lottery", "jackpot",
  "forex trading", "crypto trading", "binary options", "porn", "xxx",
  "adult content", "viral video", "telegram channel", "telegram group",
  // Spanish
  "apuestas", "casino en línea", "ruleta", "tragamonedas", "lotería",
  "pornografía", "video viral",
  // French
  "paris sportifs", "casino en ligne", "machines à sous", "loterie",
  "pornographie", "vidéo virale",
  // Russian / Kazakh Cyrillic stems
  "казино", "рулетк", "ставки на спорт", "букмекер", "слоты", "лотере",
  "форекс", "криптовалют", "порно", "вирусное видео", "телеграм",
  "ойын автомат", "құмар", "лотерея",
];
const SPAM_SLUG_TOKENS = new Set([
  ...SPAM_TERMS.filter((term) => !term.includes(" ")),
  "casino", "casinos", "kazino", "cazino", "bet", "bets", "mostbet",
  "slot", "slots", "spin", "spins", "poker", "gamstop", "igaming",
  "bookmaker", "bookmakers", "blackjack", "wager", "gambling", "gamble",
  "aviator", "crypto", "bitcoin", "parimatch", "1xbet", "melbet", "betway",
  "baccarat", "bonusy", "bonos",
]);
const AMBIGUOUS_SLUG_TOKENS = new Set(["slot", "slots", "spin", "spins", "bet", "bets", "crypto", "bonos", "wager"]);

const DOMAIN_TERMS = [
  "gas", "regulator", "kompor", "selang", "dapur", "masak", "memasak",
  "elpiji", "lpg", "tabung", "magic com", "rice cooker", "cooker hood",
  "air fryer", "blender", "kettle", "teko", "steamer", "kipas", "reseller",
  "gascomp", "superlock", "oven", "panci", "penggorengan", "resep", "makanan",
  "bisnis", "usaha", "rumah", "interior", "keluarga", "liburan", "tips",
  "trik", "giveaway", "hemat", "keamanan", "instalasi", "garansi",
];

const ID_EN_STOPWORDS = new Set(
  ("yang dan di ke dari untuk dengan ini itu pada adalah atau juga tidak akan " +
    "dalam saat bisa kita anda kami agar karena sudah lebih the of and to in " +
    "is that for with on as are this be it by from or at an your you can").split(" "),
);
const OTHER_STOPWORDS = new Set(
  ("el la los las de del que y en un una es por con para se su al lo como " +
    "le les des du et est un une pour dans qui sur pas plus avec der die das " +
    "und ist nicht ein eine mit von zu den im auf für o os da do em não uma").split(" "),
);

// Case folding that keeps every string index, so hits can be cut out of the original text.
const fold = (text: string): string =>
  text.replace(/[\p{Changes_When_Lowercased}ſ]/gu, (char) => {
    if (char === "ſ") return "s";
    const lower = char.toLowerCase();
    return lower.length === char.length ? lower : char;
  });

/** Lower-cased, non-overlapping matches in text order; longer terms win. */
function termMatcher(terms: readonly string[]): (text: string) => string[] {
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  const cyrillic = (term: string): boolean => /\p{Script=Cyrillic}/u.test(term);
  // Latin terms need both boundaries; Cyrillic terms are stems and need only a leading one.
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:(?:${sorted.filter((t) => !cyrillic(t)).join("|")})(?![\\p{L}\\p{N}])` +
      `${sorted.filter(cyrillic).map((t) => `|${t}`).join("")})`,
    "gu",
  );
  return (text) =>
    Array.from(fold(text).matchAll(pattern), (hit) =>
      text.slice(hit.index, hit.index + hit[0].length).toLowerCase());
}

const spamHits = termMatcher(SPAM_TERMS);
const domainHits = termMatcher(DOMAIN_TERMS);

export const str = (value: unknown): string => (typeof value === "string" ? value : "");
export const entry = (value: unknown): Entry => (typeof value === "object" && value !== null ? (value as Entry) : {});
export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const collapse = (text: string): string => text.replace(/\s+/g, " ").trim();

/** `text.slice(0, count)` that never leaves half of a surrogate pair. */
const prefix = (text: string, count: number): string => text.slice(0, count).replace(/[\uD800-\uDBFF]$/, "");

/** Plain text of a node tree. Block-level tags are separated by spaces. */
export function nodesText(nodes: unknown): string {
  const parts: string[] = [];
  const visit = (children: unknown): void => {
    for (const child of list(children)) {
      const node = entry(child);
      if (typeof node.text === "string") parts.push(node.text);
      if (node.tag === "img" && str(node.alt)) parts.push(str(node.alt));
      visit(node.children);
      parts.push(" ");
    }
  };
  visit(nodes);
  return collapse(parts.join(" "));
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

type Text = { title: string; excerpt: string; body: string; all: string };

function analyse(record: Entry): Text {
  const body = nodesText(record.nodes);
  const title = str(record.title);
  const excerpt = str(record.excerpt);
  return { title, excerpt, body, all: `${title} ${excerpt} ${body}`.trim() };
}

const verdict = (
  action: Verdict["action"],
  rule: string,
  reason: string,
  signals: string[],
  redirectTo?: string,
): Verdict => ({ action, rule, reason, signals, ...(redirectTo ? { redirectTo } : {}) });

const needsAgent = (reason: string, signals: string[]): Verdict => verdict("needs-agent", "needs-agent", reason, signals);

function spamRule(text: Text): Verdict | null {
  const titleHits = spamHits(text.title);
  const bodyHits = spamHits(`${text.excerpt} ${text.body}`);
  const words = wordsOf(text.body).length || 1;
  const dense = bodyHits.length >= SPAM_BODY_HITS && bodyHits.length / words >= SPAM_BODY_DENSITY;
  if (!titleHits.length && !dense) return null;
  const terms = [...new Set([...titleHits, ...bodyHits])].slice(0, 8);
  return verdict(
    "drop",
    "spam-topic",
    `Spam topic (${titleHits.length ? "title" : "body density"}); matched terms: ${terms.join(", ")}`,
    [
      ...(titleHits.length ? ["spam-title"] : []),
      ...(dense ? ["spam-density"] : []),
      ...terms.map((term) => `term:${term}`),
    ],
  );
}

function spamSlugRule(record: Entry, spam: Verdict | null): Verdict | null {
  if (record.kind !== "post" && record.kind !== "page") return null;
  const terms = [...new Set(str(record.slug).toLowerCase().split("-").filter((part) => SPAM_SLUG_TOKENS.has(part)))];
  // Ambiguous words ("slot burner", "slots pemanggang") need a second, different token or spam
  // in the body before they count.
  const strong = terms.some((term) => !AMBIGUOUS_SLUG_TOKENS.has(term));
  if (!terms.length || (!strong && terms.length < 2 && !spam?.signals.includes("spam-density"))) return null;
  return verdict("drop", "spam-slug", `Spam slug; matched segments: ${terms.join(", ")}`,
    terms.map((term) => `term:${term}`));
}

function languageRule(text: Text): Verdict | null {
  const letters = text.all.match(/\p{L}/gu) ?? [];
  if (letters.length < 20) return null;
  const ratio = letters.filter((letter) => !/\p{Script=Latin}/u.test(letter)).length / letters.length;
  if (ratio > NON_LATIN_RATIO)
    return verdict("drop", "off-language", `${Math.round(ratio * 100)}% of letters are non-Latin script`,
      ["non-latin-script"]);
  const words = wordsOf(text.all);
  if (words.length < STOP_WORD_MIN_WORDS) return null;
  const share = (stopWords: Set<string>): number => words.filter((word) => stopWords.has(word)).length / words.length;
  const idEn = share(ID_EN_STOPWORDS);
  const other = share(OTHER_STOPWORDS);
  if (idEn >= STOP_WORD_ID_EN_MAX || other < STOP_WORD_OTHER_MIN) return null;
  return verdict(
    "drop",
    "off-language",
    `Text is mostly not Indonesian or English (stop-word ratio ${(idEn * 100).toFixed(1)}% vs ${(other * 100).toFixed(1)}%)`,
    ["foreign-stopwords"],
  );
}

function placeholderRule(record: Entry, text: Text): Verdict | null {
  const { kind } = record;
  const signals: string[] = [];
  if (/-copy(-\d+)?$/.test(str(record.slug))) signals.push("copy-slug");
  if (/lorem ipsum/i.test(text.all)) signals.push("lorem-ipsum");
  if (kind !== "page" && kind !== "product" && text.body.length < PLACEHOLDER_MIN_CHARS) signals.push("short-body");
  if (!signals.length) return null;
  // Pages with lorem ipsum may be required pages rendered from a fixed layout.
  if (kind === "page" && !signals.includes("copy-slug"))
    return verdict("needs-agent", "placeholder-page",
      "Page contains placeholder text; the owner must decide how it is handled", signals);
  return verdict(
    "drop",
    "placeholder",
    `Placeholder content (${signals.join(", ")}); body ${text.body.length} characters`,
    signals,
    kind === "guide" ? GUIDE_INDEX : kind === "post" ? BLOG_INDEX : undefined,
  );
}

function duplicateRule(record: Entry): Verdict | null {
  if (record.kind !== "page") return null;
  if (EXTERNAL_FLOW_PAGES.has(record.path))
    return verdict("drop", "external-flow",
      "Warranty claim flow lives in the support app; routing config redirects this path", ["external-flow"]);
  const target = DUPLICATE_PAGES.get(record.path);
  return target ? verdict("drop", "duplicate-page", `Duplicate of ${target}`, ["duplicate-page"], target) : null;
}

// Without the `i` and `u` shorthand so that `\b`-like boundaries stay ASCII for the address.
const anyCase = (word: string): string =>
  word.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}${c === "k" ? "\\u212A" : ""}]`);
const START = "(?<![0-9A-Z_a-z])";
const ADDRESS = new RegExp(
  `${START}(?:${anyCase("jl")}\\.|${anyCase("jalan")})\\s+[\\p{L}0-9 .]+?` +
    `${START}(?:${anyCase("no")}\\.?|${anyCase("nomor")}|${anyCase("blok")})\\s*[0-9]+` +
    `|${START}${anyCase("rt")}\\s*[0-9]+\\s*/\\s*${anyCase("rw")}\\s*[0-9]+`,
  "u",
);
export const PHONE = /(?:\+?62|\b0)[\s-]?8\d{1,3}[\s-]?\d{3,4}[\s-]?\d{2,5}|\+?\d[\d\s().-]{8,}\d/;
export const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/u;
const PERSON = /\b(?:NIK|KTP|nomor rekening|no\.? rek(?:ening)?)\b/i;
const PRICE = /\bRp\.?\s?\d/i;
const DISCOUNT = /\b(?:diskon|potongan harga|cashback|flash sale|promo|giveaway|undian|kuis|lomba)\b/i;
const DATED_EVENT = /\b(?:berlaku|periode|hingga|sampai|s\/d|tanggal|deadline)\b[^.]{0,40}\b(?:19|20)\d{2}\b/i;

/** Shorter digit runs are prices, dates and the like, not phone numbers. */
export const isPhoneNumber = (match: string): boolean => (match.match(/\d/g)?.length ?? 0) >= 9;

function reviewSignals(text: Text): string[] {
  const signals: string[] = [];
  if (text.body.length < THIN_CHARS) signals.push("thin");
  if (!domainHits(`${text.title} ${text.body}`).length) signals.push("off-topic");
  if (PRICE.test(text.all) || DISCOUNT.test(text.all) || DATED_EVENT.test(text.all)) signals.push("promo-stale");
  // Every match counts: a date before the number also looks like a digit run.
  const phone = text.all.matchAll(new RegExp(PHONE, "g")).some(([match]) => isPhoneNumber(match));
  if (phone || EMAIL.test(text.all) || ADDRESS.test(text.all) || PERSON.test(text.all))
    signals.push("contact-or-person-data");
  return signals;
}

const domainTerms = (text: Text): string[] => [...new Set(domainHits(`${text.title} ${text.body}`))].slice(0, 5);

function keepReason(record: Entry, text: Text): string {
  const terms = domainTerms(text);
  const label = record.kind === "post" ? "article" : record.kind === "guide" ? "installation guide" : String(record.kind);
  const date = str(record.date) ? prefix(str(record.date), 10) : "undated";
  const base = terms.length
    ? `Gascomp-related ${label} (domain terms: ${terms.join(", ")})`
    : `Passed all triage rules (${label})`;
  const length = String(text.body.length).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${base}; ${date}; ${length} characters`;
}

/** The decision for one record, by the first rule that applies. */
export function triageRecord(record: Entry): Verdict {
  const text = analyse(record);
  const spam = spamRule(text);
  const found = spamSlugRule(record, spam) ?? spam ?? (record.kind === "post" ? languageRule(text) : null);
  if (found) return found;
  // "hidden-injection": a subtree was removed at import; "hidden-style": content that the
  // source hid with a generic style was kept. Either way a person reads the record.
  const removed = entry(record.removed);
  const hidden = ["hidden-injection", "hidden-style"].filter((key) => {
    const count = removed[key];
    return typeof count === "number" && count > 0;
  });
  const placeholder = placeholderRule(record, text);
  if (placeholder) {
    if (placeholder.action === "needs-agent" && hidden.length) {
      placeholder.signals.push(...hidden);
      placeholder.reason += `; ${hidden.join(", ")} requires human review`;
    }
    return placeholder;
  }
  const duplicate = duplicateRule(record);
  if (duplicate) return duplicate;
  if (hidden.length)
    return needsAgent(`Needs human review: ${hidden.join(", ")}`,
      [...hidden, ...(record.kind === "post" ? reviewSignals(text) : [])]);
  if (record.kind === "post") {
    const signals = reviewSignals(text);
    if (signals.length) return needsAgent(`Needs review: ${signals.join(", ")}`, signals);
  }
  return verdict("keep", "default-keep", keepReason(record, text), domainTerms(text).map((term) => `domain:${term}`));
}

const excerptOf = (record: Entry): string => prefix(nodesText(record.nodes) || str(record.excerpt), EXCERPT_CHARS);

/** Decisions for decided records, pending entries for the ones that need a reviewer. */
export function triageSnapshot(snapshot: unknown): { decisions: Decision[]; pending: Pending[] } {
  const { records } = entry(snapshot);
  if (!Array.isArray(records)) throw new Error("Invalid snapshot");
  const keys = new Set<string>();
  const results = records.map((item) => {
    const record = entry(item);
    const key = recordKey(record);
    if (keys.has(key)) throw new Error(`Duplicate record key ${key}`);
    keys.add(key);
    return { record, key, result: triageRecord(record) };
  });
  for (const item of results) {
    const { record, result } = item;
    if (result.action === "drop" && record.path === HOME)
      item.result = needsAgent(`The home page is never dropped by a rule (${result.rule})`,
        [...result.signals, "home-protected"]);
  }
  // Redirect targets must be kept records; demotion can orphan other redirects, so iterate.
  for (let changed = true; changed;) {
    changed = false;
    const kept = new Set(results.filter((e) => e.result.action === "keep").map((e) => e.record.path));
    for (const item of results) {
      const { action, redirectTo, rule, signals } = item.result;
      if (action !== "drop" || !redirectTo || kept.has(redirectTo)) continue;
      item.result = needsAgent(`Redirect target ${redirectTo} is not a kept record (${rule})`,
        [...signals, "redirect-target-missing"]);
      changed = true;
    }
  }
  const decisions: Decision[] = [];
  const pending: Pending[] = [];
  for (const { record, key, result } of results) {
    const digest = recordDigest(record);
    const { rule, reason, signals } = result;
    if (result.action === "needs-agent") {
      const { kind, path, title } = record;
      pending.push({ key, digest, kind, path, title, rule, reason, signals, excerpt: excerptOf(record) });
    } else decisions.push({ key, digest, ...result });
  }
  return { decisions, pending };
}
