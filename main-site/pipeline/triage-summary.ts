// The Markdown summary of a review, in Indonesian, for the owner. It contains titles, paths and
// reasons only, never body text (curated pages excepted: their published blocks are listed).

import { recordKey } from "./digest";
import { collapse, EMAIL, entry, type Entry, isPhoneNumber, list, nodesText, PHONE } from "./triage-rules";

const NOT_MIGRATED = [
  "Tag (taxonomi tag WordPress)",
  "Penulis dan profil pengguna",
  "Komentar pengunjung",
  "Pelacak, piksel, dan skrip analitik pihak ketiga",
  "Pendaftaran newsletter lama",
];

const maskSensitive = (value: string): string =>
  value
    .replace(new RegExp(EMAIL, "gu"), "[email disamarkan]")
    .replace(new RegExp(PHONE, "g"), (match) => (isPhoneNumber(match) ? "[telepon disamarkan]" : match));

const cell = (value: unknown): string => collapse(maskSensitive(String(value)).replace(/\|/g, "\\|"));

export function summarize(snapshot: unknown, review: unknown, reviewDigest: string | null): string {
  const byKey = new Map(list(entry(snapshot).records).map((r) => [recordKey(entry(r)), entry(r)]));
  const rows = list(entry(review).decisions).map((item) => {
    const d = entry(item);
    return { d, r: byKey.get(String(d.key)) };
  });
  type Row = (typeof rows)[number];
  const title = ({ d, r }: Row): string => cell(r?.title ?? d.key);
  const path = ({ r }: Row): string => cell(r?.path ?? "?");
  const redirect = (d: Entry): string => (d.redirectTo ? `; dialihkan ke \`${cell(d.redirectTo)}\`` : "");

  const lines = [
    "# Ringkasan tinjauan konten situs utama",
    "",
    "## Jumlah keputusan",
    "",
    "| Jenis | Pertahankan | Hapus |",
    "| --- | ---: | ---: |",
  ];
  for (const kind of ["page", "post", "product", "guide"]) {
    const mine = rows.filter((row) => row.r?.kind === kind);
    const count = (action: string): number => mine.filter((row) => row.d.action === action).length;
    lines.push(`| ${kind} | ${count("keep")} | ${count("drop")} |`);
  }

  lines.push("", "## Daftar yang dihapus", "");
  const drops = rows.filter((row) => row.d.action === "drop");
  if (!drops.length) lines.push("Tidak ada.");
  for (const rule of [...new Set(drops.map((row) => String(row.d.rule)))].sort()) {
    lines.push(`### Aturan: ${cell(rule)}`, "");
    for (const row of drops.filter((x) => String(x.d.rule) === rule))
      lines.push(`- ${title(row)} (\`${path(row)}\`): ${cell(row.d.reason)}${redirect(row.d) || "; tanpa pengalihan"}`);
    lines.push("");
  }

  lines.push("## Daftar yang dipertahankan", "", "| Jenis | Judul | Path |", "| --- | --- | --- |");
  for (const row of rows.filter((x) => x.d.action === "keep"))
    lines.push(`| ${String(row.r?.kind ?? "?")} | ${title(row)} | ${path(row)} |`);

  lines.push("", "## Butuh keputusan pemilik", "");
  const reviewed = rows.filter((row) => String(row.d.rule) === "agent-review");
  if (!reviewed.length) lines.push("Tidak ada.");
  for (const row of reviewed)
    lines.push(`- ${row.d.action === "keep" ? "Pertahankan" : "Hapus"}: ${title(row)} (\`${path(row)}\`): ` +
      `${cell(row.d.reason)}${redirect(row.d)}`);

  lines.push("", "## Halaman yang dikurasi", "");
  const curated = rows.flatMap(({ d, r }) => (Array.isArray(d.keepNodes) && r ? [{ keep: d.keepNodes, r }] : []));
  if (!curated.length) lines.push("Tidak ada.");
  for (const { keep, r } of curated) {
    const nodes = list(r.nodes);
    lines.push(
      `### ${cell(r.title)} (\`${cell(r.path)}\`)`,
      "",
      `Hanya ${keep.length} dari ${nodes.length} blok yang diterbitkan. Teks yang diterbitkan:`,
      "",
    );
    for (const index of keep) {
      const text = typeof index === "number" ? nodesText([nodes[index]]) : "";
      if (text) lines.push(`- ${text.replace(/\|/g, "\\|")}`);
    }
    lines.push("");
  }

  lines.push("", "## Sengaja tidak dimigrasikan", "", ...NOT_MIGRATED.map((item) => `- ${item}`));
  const digest = reviewDigest ?? "";
  const shown = /^[a-f0-9]{64}$/.test(digest) ? digest : cell(digest);
  lines.push("", `Digest tinjauan (sha256 review.json): \`${shown}\``, "");
  return lines.join("\n");
}
