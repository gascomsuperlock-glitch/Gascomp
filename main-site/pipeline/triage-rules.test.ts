import { describe, expect, test } from "bun:test";
import { recordDigest, recordKey } from "./digest";
import { type Entry, nodesText, triageRecord, triageSnapshot } from "./triage-rules";
import { summarize } from "./triage-summary";

const KITCHEN = "Memasang selang kompor gas dengan benar membuat dapur lebih aman untuk keluarga. " +
  "Periksa regulator dan karet tabung elpiji secara berkala.";

const long = (sentence: string, times = 12): string => Array(times).fill(sentence).join(" ");
const para = (text: string) => ({ tag: "p", children: [{ text }] });

let id = 0;
const make = (kind: string, path: string, title: string, text: string): Entry => ({
  id: ++id, kind, path, slug: path.split("/").filter(Boolean).pop() ?? "home", title,
  date: "2023-05-12T00:00:00Z", modified: null, excerpt: "", nodes: [para(text)],
  forms: [], removed: {}, images: [], categories: [],
});
const goodPost = () => make("post", "/tips-kompor/", "Tips merawat kompor", long(KITCHEN));
const article = (extra: string, title = "Info kompor") => make("post", "/a/", title, `${long(KITCHEN)} ${extra}`);
const signals = (record: Entry): string[] => triageRecord(record).signals;
const rule = (record: Entry): string => triageRecord(record).rule;

test("nodesText walks nested nodes and image descriptions", () => {
  expect(nodesText([{ tag: "div", children: [{ text: "a" }, para("b c")] }])).toBe("a b c");
  expect(nodesText([{ tag: "img", alt: "foto kompor" }])).toBe("foto kompor");
});

describe("spam", () => {
  test("a term in the title drops", () => {
    const result = triageRecord(make("post", "/x/", "Casino roulette bonus", long(KITCHEN)));
    expect(result).toMatchObject({ action: "drop", rule: "spam-topic" });
    expect(result.signals).toEqual(["spam-title", "term:casino", "term:roulette"]);
  });

  test("dense terms in the body drop, also Cyrillic stems and Spanish", () => {
    expect(rule(make("post", "/y/", "Новости", long("Лучшее казино онлайн, рулетка и ставки на спорт.", 3)))).toBe("spam-topic");
    expect(rule(make("post", "/z/", "Noticias", long("Las apuestas y el casino en línea con ruleta.", 4)))).toBe("spam-topic");
  });

  test("longest term wins, Latin terms need boundaries, stems only a leading one", () => {
    const terms = (title: string) => signals(make("post", "/b/", title, long(KITCHEN))).filter((s) => s.startsWith("term:"));
    expect(terms("Judi Online dan JUDI")).toEqual(["term:judi online", "term:judi"]);
    expect(terms("casinos xxxl 7casino slot machinesx")).toEqual([]);
    expect(terms("Казиноооо рулетка")).toEqual(["term:казино", "term:рулетк"]);
    expect(terms("ſlot\u212A lain, ſlot88")).toEqual(["term:ſlot88"]);
  });

  test("slug segments: strong tokens drop, ambiguous ones need support", () => {
    const slug = (value: string, extra: Entry = {}) => ({ ...goodPost(), slug: value, ...extra });
    for (const token of ["casino", "judi", "slot88", "lotería", "1xbet"])
      expect(signals(slug(`sample-${token}-article`))).toEqual([`term:${token}`]);
    for (const value of ["slot-burner", "casinostove", "slotted-burner", "slot-dan-slot", "cara-bet-kompor", ""])
      expect(rule(slug(value))).toBe("default-keep");
    for (const value of ["slot-spin-sample", "slot-bet-online", "main-CASINO-malam"])
      expect(rule(slug(value))).toBe("spam-slug");
    expect(rule(slug("slot-x", { nodes: [para("casino roulette jackpot")] }))).toBe("spam-slug");
    expect(rule(slug("casino-slot", { kind: "product" }))).toBe("default-keep");
  });
});

test("a kitchen article is kept with its terms, date and length", () => {
  const { action, reason } = triageRecord(make("post", "/slot/", "Membersihkan slot burner", long(KITCHEN)));
  expect(action).toBe("keep");
  expect(reason).toMatch(/^Gascomp-related article \(domain terms: .+\); 2023-05-12; 1,\d{3} characters$/);
});

test("posts in another language are dropped", () => {
  const russian = make("post", "/ru/", "Путешествие", long("Это обычная статья о погоде и путешествиях по стране.", 8));
  expect(triageRecord(russian)).toMatchObject({ rule: "off-language", signals: ["non-latin-script"] });
  const french = make("post", "/fr/", "Chat maison",
    long("Le chat est dans la maison et il ne veut pas sortir avec les autres pour une promenade.", 5));
  expect(triageRecord(french)).toMatchObject({ rule: "off-language", signals: ["foreign-stopwords"] });
});

test("placeholder content is dropped, but a page waits for the owner", () => {
  expect(triageRecord(make("post", "/tips-copy-2/", "Tips", long(KITCHEN))))
    .toMatchObject({ action: "drop", rule: "placeholder", redirectTo: "/blog/" });
  expect(triageRecord(make("guide", "/g/", "Panduan", long("Lorem ipsum dolor sit amet", 20))).redirectTo)
    .toBe("/panduan-instalasi/");
  expect(rule(make("post", "/s/", "Singkat", "Terlalu pendek."))).toBe("placeholder");
  expect(triageRecord(make("page", "/halaman-copy/", "Halaman", "isi"))).not.toHaveProperty("redirectTo");
  expect(triageRecord(make("page", "/", "Beranda", "Lorem ipsum")))
    .toMatchObject({ action: "needs-agent", rule: "placeholder-page" });
});

test("duplicate pages and the external claim flow", () => {
  expect(triageRecord(make("page", "/produk/", "Produk", "Daftar.")))
    .toMatchObject({ rule: "duplicate-page", redirectTo: "/product/" });
  const flow = triageRecord(make("page", "/dll/", "Klaim", "Form klaim."));
  expect(flow).toMatchObject({ action: "drop", rule: "external-flow" });
  expect(flow).not.toHaveProperty("redirectTo");
});

test("posts with risky content need a reviewer", () => {
  expect(signals(make("post", "/t/", "Kompor", long("Kompor gas itu praktis untuk dapur.", 6)))).toContain("thin");
  expect(signals(make("post", "/o/", "Sepak bola", long("Pertandingan kemarin sangat seru ditonton banyak orang.", 14))))
    .toContain("off-topic");
  for (const promo of ["Harga Rp 250.000 saja.", "Berlaku sampai 31 Desember 2024."])
    expect(signals(article(promo))).toEqual(["promo-stale"]);
  for (const data of ["Hubungi 0812-3456-7890.", "Surel budi@example.com.", "Alamat Jl. Mawar No. 12.", "RT 01 / RW 02", "NIK saya",
    "2020-01-01, hubungi 081234567890."])
    expect(signals(article(data))).toEqual(["contact-or-person-data"]);
});

test("content removed or hidden at import needs a reviewer unless it is spam", () => {
  for (const kind of ["post", "page", "product", "guide"]) {
    const record = { ...goodPost(), kind, removed: { "hidden-injection": 1 } };
    expect(triageRecord(record).action).toBe("needs-agent");
    expect(signals(record)).toContain("hidden-injection");
    expect(triageRecord({ ...record, removed: { "hidden-injection": 0 } }).action).toBe("keep");
    expect(triageRecord({ ...record, title: "Casino sample" }).action).toBe("drop");
  }
  expect(triageRecord({ ...make("page", "/l/", "L", "lorem ipsum"), removed: { "hidden-style": 1 } }))
    .toMatchObject({ rule: "placeholder-page", signals: ["lorem-ipsum", "hidden-style"] });
});

describe("snapshot", () => {
  test("a redirect needs a kept target", () => {
    const duplicate = () => make("page", "/produk/", "Produk", "Daftar.");
    const kept = triageSnapshot({ records: [duplicate(), make("page", "/product/", "Product", "Katalog.")] });
    expect(kept.decisions.map((d) => d.redirectTo)).toEqual(["/product/", undefined]);
    const orphan = triageSnapshot({ records: [duplicate()] });
    expect(orphan.decisions).toEqual([]);
    expect(orphan.pending[0]!.signals).toContain("redirect-target-missing");
  });

  test("the home page is never dropped by a rule", () => {
    const out = triageSnapshot({ records: [make("page", "/", "Casino", "judi online togel")] });
    expect(out.decisions).toEqual([]);
    expect(out.pending[0]!.signals).toContain("home-protected");
  });

  test("ids that lose digits are refused", () => {
    expect(() => recordKey({ kind: "post", id: 2 ** 53 })).toThrow("safe integer");
  });

  test("decisions carry key and digest; bad input is refused", () => {
    const record = make("product", "/p/", "Regulator", "Regulator gas.");
    const [decision] = triageSnapshot({ records: [record] }).decisions;
    expect(decision).toMatchObject({ key: recordKey(record), digest: recordDigest(record), action: "keep" });
    expect(Object.keys(decision!)).toEqual(["key", "digest", "action", "rule", "reason", "signals"]);
    expect(() => triageSnapshot({ records: [record, record] })).toThrow("Duplicate record key");
    expect(() => triageSnapshot({})).toThrow("Invalid snapshot");
  });

  test("excerpts never cut a surrogate pair", () => {
    const record = make("post", "/e/", "Judul", `${"a".repeat(599)}😀 ${long(KITCHEN)} Rp 5.000`);
    expect(triageSnapshot({ records: [record] }).pending[0]!.excerpt).toBe("a".repeat(599));
  });
});

test("the summary is Indonesian, masks contact data and leaves out body text", () => {
  const post = goodPost();
  const spam = make("post", "/spam/", "Judi online", "BODY-SECRET-TEXT");
  const review = {
    decisions: [
      { key: recordKey(post), action: "keep", rule: "agent-review", reason: "Aman, hubungi 0812-3456-7890 atau a@b.id" },
      { key: recordKey(spam), action: "drop", rule: "spam-topic", reason: "Spam" },
    ],
  };
  const markdown = summarize({ records: [post, spam] }, review, "abc123");
  for (const text of ["Butuh keputusan pemilik", "Daftar yang dihapus", "tanpa pengalihan", "disamarkan"])
    expect(markdown).toContain(text);
  for (const text of ["BODY-SECRET-TEXT", "0812", "a@b.id", "- Hapus"]) expect(markdown).not.toContain(text);
  expect(markdown.endsWith("`abc123`\n")).toBe(true);
});
