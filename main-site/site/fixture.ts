// Shared by the tests: a small synthetic release and builds in throwaway directories.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defaultConfig, MainSiteIndex, SOURCE } from "../core/release";
import type { BuildOptions } from "./build";

export const REPO = resolve(import.meta.dir, "../..");
export const FIXTURE = join(REPO, "main-site/fixtures/site");
export const GOLDEN = join(REPO, "main-site/fixtures/golden");

/** Run `body` with a new directory that is removed afterwards. */
export function withScratch(body: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "main-site-test-"));
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const fixtureBuild = (out: string): BuildOptions => ({ data: FIXTURE, out, repo: REPO, config: defaultConfig() });

/** 13 posts in `/category/news/` (two pages), one page, a retired path and a redirect. */
export function sampleIndex(): MainSiteIndex {
  const record = (id: number, kind: string, path: string, date: string, more: object = {}) => ({
    id, kind, path, slug: "s", title: `Judul ${id}`, date, modified: null, excerpt: "", nodes: [], forms: [],
    removed: {}, images: [], categories: [], ...more,
  });
  const categories = [{ id: 3, name: "Berita", path: "/category/news/" }];
  return MainSiteIndex.fromJson(JSON.stringify({
    version: 2, approved: true, source: SOURCE, builtAt: "2026-01-01T00:00:00.000Z",
    approval: { reviewDigest: "a".repeat(64), approvedAt: "2026-01-01T00:00:00.000Z" },
    records: [
      record(1, "page", "/about-us/", "2025-01-01T00:00:00.000Z", { modified: "2026-02-01T00:00:00.000Z" }),
      ...Array.from({ length: 13 }, (_, n) =>
        record(10 + n, "post", `/berita-${n}/`, `2026-01-${String(n + 1).padStart(2, "0")}T00:00:00.000Z`, { categories })),
    ],
    retired: ["/gone/"], redirects: { "/old/": "/about-us/" }, media: {},
  }));
}
