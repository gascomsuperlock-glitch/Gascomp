import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "../lib/hash";
import landingFixture from "./fixtures/landing.json";
import imagesFixture from "./fixtures/landing-images.json";
import { LANDING, landingImages, landingSourceMismatches } from "./landing";
import type { ContentNode, SiteRecord } from "./types";

// The content shown to the owner for review. Update only alongside the decision recorded in
// docs/product/features/main-site.md.
const RECORDED_LANDING_DIGEST = "78162dabe1982209c55518adca6b21095103fa2c3edca473839679fdaad0dd1e";

function walk(value: unknown, visit: (item: Record<string, unknown>) => void): void {
  if (!value || typeof value !== "object") return;
  visit(value as Record<string, unknown>);
  for (const child of Object.values(value)) walk(child, visit);
}

const page = (path: string, nodes: ContentNode[], kind: SiteRecord["kind"] = "page"): SiteRecord => ({
  id: 1, kind, path, slug: "s", title: "T", date: null, modified: null, excerpt: "", nodes, forms: [], removed: {},
  images: [], categories: [],
});

/** Page records that contain every imported text, nested and with extra whitespace. */
function sourcePages(): SiteRecord[] {
  const pages = new Map<string, ContentNode[]>();
  walk(LANDING, (item) => {
    if (typeof item.text !== "string" || !Array.isArray(item.source)) return;
    const [path, index] = item.source as [string, number];
    let nodes = pages.get(path);
    if (!nodes) pages.set(path, (nodes = []));
    const node = (nodes[index] ??= { children: [] });
    node.children!.push({ tag: "p", children: [{ text: ` \n ${item.text.replace(/\s+/g, " \n  ")} \n ` }] });
  });
  return [...pages].map(([path, nodes]) => page(path, Array.from(nodes, (node) => node ?? {})));
}

test("content and image list match the reviewed fixtures", () => {
  expect(JSON.parse(JSON.stringify(LANDING))).toEqual(landingFixture);
  expect(landingImages()).toEqual(imagesFixture);
  expect(sha256Hex(JSON.stringify(LANDING))).toBe(RECORDED_LANDING_DIGEST);
});

test("content contains no prohibited copy or sections", () => {
  expect(JSON.stringify(LANDING))
    .not.toMatch(/lorem|dummy|far far away|10\.000\.000|Rp\s?\d|50%|new year|promo berakhir|best seller|trusted by/i);
  walk(LANDING, (item) => {
    expect(Object.hasOwn(item, "testimonials") || Object.hasOwn(item, "newsletter")).toBe(false);
  });
});

test("images are unique uploads of the source site", () => {
  const images = landingImages();
  expect(new Set(images).size).toBe(images.length);
  for (const src of images) expect(src).toStartWith("https://gascompsuperlock.com/wp-content/uploads/");
  expect(landingImages({ a: [{ src: "x" }, { b: { src: "x" } }, { src: 1 }] })).toEqual(["x"]);
});

test("copy matches nested source nodes regardless of whitespace", () => {
  expect(landingSourceMismatches(sourcePages())).toEqual([]);
});

test("changed copy, missing nodes and missing pages are reported; layout copy is not", () => {
  const content = {
    changed: { text: "Expected copy", source: ["/", 0] },
    absentNode: { text: "Absent node", source: ["/", 8] },
    absentPage: { text: "Absent page", source: ["/missing/", 0] },
    layout: { text: "Layout copy", source: "layout" },
  };
  expect(landingSourceMismatches([page("/", [{ text: "Changed copy" }])], content)).toEqual([
    { text: "Expected copy", path: "/", node: 0 },
    { text: "Absent node", path: "/", node: 8 },
    { text: "Absent page", path: "/missing/", node: 0 },
  ]);
  expect(landingSourceMismatches([], { layout: content.layout })).toEqual([]);
});

test("only page records count as sources", () => {
  const all = landingSourceMismatches([]);
  expect(all).toHaveLength(51);
  const records = sourcePages().map((r) => (r.path === "/kontak/" ? { ...r, kind: "post" as const } : r));
  expect(landingSourceMismatches(records)).toEqual(all.filter((m) => m.path === "/kontak/"));
});

const snapshot = join(import.meta.dir, "../../.data/main-site/snapshot.json");

test.skipIf(!existsSync(snapshot))("the private reviewed snapshot contains every imported text", () => {
  const { records } = JSON.parse(readFileSync(snapshot, "utf8")) as { records: SiteRecord[] };
  expect(landingSourceMismatches(records).map(({ path, node }) => `${path}#${node}`)).toEqual([]);
});
