import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { SiteRecord } from "../core/types";
import { sha256Hex } from "../lib/hash";
import { recordDigest, recordKey, reviewDigest } from "./digest";
import { collectImages, prepareRelease, recordApproval, type ReleaseEnv, selectRelease } from "./release";

const scratch: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "gs-release-"));
  scratch.push(dir);
  return dir;
};
afterAll(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const listing = (dir: string) => readdirSync(dir).sort();

const record = (id: number, path: string, extra: object = {}) =>
  ({ id, kind: id === 1 ? "page" : "post", path, slug: "s", title: "T", excerpt: "", nodes: [], images: [], categories: [], ...extra }) as unknown as SiteRecord;
const records = () => [record(1, "/"), record(2, "/old/"), record(3, "/retired/")];
const snapshotOf = (list: SiteRecord[]) => ({ version: 2, source: "https://gascompsuperlock.com", records: list });
const reviewOf = (list: SiteRecord[]) => ({
  version: 2,
  decisions: list.map((r): Record<string, unknown> => ({
    key: recordKey(r), digest: recordDigest(r), action: r.id === 1 ? "keep" : "drop",
    reason: "Synthetic review", rule: "agent-review", signals: [],
  })),
});
const DIGEST = "a".repeat(64);
const approval = { reviewDigest: DIGEST, approvedAt: "2026-11-17T00:00:00.000Z", quote: "Approved synthetic review" };
const select = (review: unknown, list = records(), given: unknown = approval) =>
  selectRelease(snapshotOf(list), review, given, DIGEST);

describe("selectRelease", () => {
  test("separates redirects and retired paths and omits the quote", () => {
    const review = reviewOf(records());
    review.decisions[1]!.redirectTo = "/";
    const result = select(review);
    expect(Object.keys(result)).toEqual(
      ["version", "approved", "source", "builtAt", "approval", "records", "retired", "redirects", "media"]);
    expect(result.records).toEqual([records()[0]!]);
    expect(result.retired).toEqual(["/retired/"]);
    expect(result.redirects).toEqual({ "/old/": "/" });
    expect(result.approval).toEqual({ reviewDigest: DIGEST, approvedAt: approval.approvedAt });
  });

  test("rejects broken reviews", () => {
    type Review = ReturnType<typeof reviewOf>;
    const first = (patch: object) => (r: Review) => void Object.assign(r.decisions[0]!, patch);
    const second = (patch: object) => (r: Review) => void Object.assign(r.decisions[1]!, patch);
    const cases: Record<string, (review: Review) => void> = {
      "missing rule": (r) => void delete r.decisions[0]!.rule,
      "empty rule": first({ rule: " " }),
      "missing signals": (r) => void delete r.decisions[0]!.signals,
      "stale digest": first({ digest: "old" }),
      "pending action": first({ action: "pending" }),
      "empty reason": first({ reason: " " }),
      "missing decision": (r) => void r.decisions.pop(),
      "duplicate key": (r) => void (r.decisions[1] = r.decisions[0]!),
      "unknown key": second({ key: "post-99" }),
      "old review": (r) => void (r.version = 1),
      "dropped home": first({ action: "drop" }),
      "redirect on keep": first({ redirectTo: "/old/" }),
      "dropped redirect": second({ redirectTo: "/retired/" }),
      "unknown redirect": second({ redirectTo: "/unknown/" }),
      "self redirect": second({ redirectTo: "/old/" }),
    };
    for (const [name, mutate] of Object.entries(cases)) {
      const review = reviewOf(records());
      mutate(review);
      expect(() => select(review), name).toThrow();
    }
  });

  test("requires the current approval, a v2 snapshot and unique permalinks", () => {
    const review = reviewOf(records());
    for (const given of [null, { ...approval, quote: " " }, { ...approval, approvedAt: "yesterday" },
      { ...approval, approvedAt: "2026-02-30T00:00:00Z" }, { ...approval, reviewDigest: "b".repeat(64) }])
      expect(() => select(review, records(), given)).toThrow("approval");
    expect(() => selectRelease({ ...snapshotOf(records()), version: 1 }, review, approval, DIGEST)).toThrow();
    const duplicate = [record(1, "/"), record(2, "/"), record(3, "/retired/")];
    expect(() => select(reviewOf(duplicate), duplicate)).toThrow("Duplicate permalink");
  });

  test("curated keep decisions publish only reviewed nodes and rebuild the excerpt", () => {
    const list = records();
    list[0]!.excerpt = "removed promo";
    list[0]!.nodes = ["removed promo", "kept one", "kept two"].map((text) => ({ tag: "p", children: [{ text }] }));
    const decide = (keepNodes: unknown, index = 0) => {
      const review = reviewOf(list);
      review.decisions[index]!.keepNodes = keepNodes;
      return select(review, list);
    };
    const [kept] = decide([1, 2]).records;
    expect(kept!.nodes).toEqual(list[0]!.nodes.slice(1));
    expect(kept!.excerpt).toBe("kept one kept two");
    expect(list[0]!.nodes).toHaveLength(3);
    expect(decide([]).records[0]!.excerpt).toBe("");
    for (const bad of [[2, 0], [0, 0], [3], [-1], ["0"], "0", null]) expect(() => decide(bad)).toThrow();
    expect(() => decide([], 1)).toThrow();
  });

  test("images are collected once, in first-use order", () => {
    const item = {
      nodes: [{ children: [{ tag: "img", src: "one" }] }],
      shortNodes: [{ children: [{ tag: "img", src: "three" }] }],
      images: [{ src: "one" }, { src: "two" }],
    } as unknown as SiteRecord;
    expect(collectImages([item])).toEqual(["one", "three", "two"]);
  });
});

describe("recordApproval", () => {
  const reviewDir = () => {
    const dir = tempDir();
    const text = '{"version":2,"decisions":[]}\n';
    writeFileSync(join(dir, "review.json"), text);
    return { dir, digest: reviewDigest(text) };
  };

  test("keeps the exact words privately and requires replace", () => {
    const { dir, digest } = reviewDir();
    const quote = "Approved the synthetic summary.";
    expect(recordApproval(dir, digest, quote, false)).not.toHaveProperty("quote");
    const path = join(dir, "approval.json");
    expect(json(path)).toMatchObject({ reviewDigest: digest, quote });
    expect(statSync(path).mode & 0o777).toBe(0o600);
    const before = readFileSync(path, "utf8");
    expect(() => recordApproval(dir, digest, quote, false)).toThrow("already exists");
    expect(readFileSync(path, "utf8")).toBe(before);
    recordApproval(dir, digest, "A replacement approval.", true);
    expect(json(path).quote).toBe("A replacement approval.");
    expect(listing(dir)).toEqual(["approval.json", "review.json"]);
  });

  test("rejects invalid quotes and stale digests without writing", () => {
    const { dir, digest } = reviewDir();
    for (const quote of ["", "  ", "a".repeat(501)])
      expect(() => recordApproval(dir, digest, quote, false)).toThrow("quote");
    for (const bad of ["", "invalid", "f".repeat(64)])
      expect(() => recordApproval(dir, bad, "words", false)).toThrow("digest");
    expect(listing(dir)).toEqual(["review.json"]);
  });
});

describe("prepareRelease", () => {
  const SOURCE = "https://gascompsuperlock.com/wp-content/uploads/2026/test.png";
  const SECOND = "https://gascompsuperlock.com/wp-content/uploads/synthetic-second.png";

  function releaseDir(...urls: string[]): string {
    return releaseDirOf(record(1, "/", { images: urls.map((src) => ({ src, alt: "Synthetic" })) }));
  }

  function releaseDirOf(home: SiteRecord): string {
    const dir = tempDir();
    const review = JSON.stringify(reviewOf([home]));
    writeFileSync(join(dir, "snapshot.json"), JSON.stringify(snapshotOf([home])));
    writeFileSync(join(dir, "review.json"), review);
    writeFileSync(join(dir, "approval.json"), JSON.stringify({ ...approval, reviewDigest: reviewDigest(review) }));
    return dir;
  }

  function env(answer: (url: string) => Response = (url) => { throw new Error(`Unexpected download of ${url}`); }) {
    const urls: string[] = [];
    const waits: number[] = [];
    const value: ReleaseEnv = {
      transport: async (url) => {
        urls.push(url);
        return answer(url);
      },
      sleep: (ms) => void waits.push(ms),
      landingImages: [],
    };
    return { ...value, urls, waits };
  }

  const solid = () => sharp({ create: { width: 20, height: 20, channels: 3, background: "#0000ff" } });
  const png = () => solid().png().toBuffer();
  const image = (bytes: Buffer) => new Response(new Uint8Array(bytes));

  function stage(dir: string, bytes: Buffer, hash: string, url: string): void {
    const staging = join(dir, "product-media-staging");
    mkdirSync(staging);
    writeFileSync(join(staging, "manifest.json"), JSON.stringify({ results: [{ url, hash }] }));
    writeFileSync(join(staging, `${hash}.webp`), bytes);
  }

  test("a dry run validates the approval and counts without writing", async () => {
    const dir = releaseDir(SOURCE);
    const before = listing(dir);
    expect(await prepareRelease(dir, "dry-run", env())).toMatchObject(
      { kept: { page: 1, post: 0, product: 0, guide: 0 }, imagesToFetch: 1, written: false });
    expect(listing(dir)).toEqual(before);
    writeFileSync(join(dir, "review.json"), `${readFileSync(join(dir, "review.json"), "utf8")}\n`);
    expect(prepareRelease(dir, "dry-run", env())).rejects.toThrow("approval");
    rmSync(join(dir, "approval.json"));
    expect(prepareRelease(dir, "dry-run", env())).rejects.toThrow("approval");
  });

  test("the review template is pending and never overwrites a review", async () => {
    const dir = releaseDir(SOURCE);
    expect(prepareRelease(dir, "review-template", env())).rejects.toThrow();
    rmSync(join(dir, "review.json"));
    await prepareRelease(dir, "review-template", env());
    const review = json(join(dir, "review.json"));
    expect(review.decisions[0]).toEqual(
      { key: "page-1", digest: review.decisions[0].digest, action: "pending", reason: "", rule: "", signals: [] });
  });

  test("verified staging files are copied, then reused under the same name", async () => {
    const dir = releaseDir(SOURCE);
    const bytes = await solid().webp().toBuffer();
    const name = `${sha256Hex(bytes)}.webp`;
    stage(dir, bytes, sha256Hex(bytes), SOURCE);
    expect(await prepareRelease(dir, "dry-run", env())).toMatchObject({ imagesAlreadyCached: 1, imagesToFetch: 0 });
    await prepareRelease(dir, "write", env());
    expect(readFileSync(join(dir, "media", name)).equals(bytes)).toBe(true);
    expect(statSync(join(dir, "media", name)).mode & 0o777).toBe(0o600);
    expect(json(join(dir, "media-cache.json"))[SOURCE]).toBe(name);
    rmSync(join(dir, "product-media-staging"), { recursive: true });
    await prepareRelease(dir, "write", env());
    expect(json(join(dir, "release.json")).media[SOURCE]).toBe(`/main-media/${name}`);
  });

  test("tampered staging and invalid cached files are not reused", async () => {
    const dir = releaseDir(SOURCE);
    stage(dir, await solid().webp().toBuffer(), "a".repeat(64), SOURCE);
    const invalid = Buffer.from("not a WebP");
    mkdirSync(join(dir, "media"));
    writeFileSync(join(dir, "media", `${sha256Hex(invalid)}.webp`), invalid);
    writeFileSync(join(dir, "media-cache.json"), JSON.stringify({ [SOURCE]: `${sha256Hex(invalid)}.webp` }));
    const failing = env(() => new Response(null, { status: 500 }));
    expect(await prepareRelease(dir, "dry-run", failing)).toMatchObject({ imagesToFetch: 1 });
    expect(prepareRelease(dir, "write", failing)).rejects.toThrow("Image download failed");
    expect(existsSync(join(dir, "release.json"))).toBe(false);
  });

  test("a failed batch keeps the release, resumes its media and throttles", async () => {
    const dir = releaseDir(SOURCE, SECOND);
    const bytes = await png();
    writeFileSync(join(dir, "release.json"), "previous release");
    const failing = env((url) => (url === SECOND ? new Response(null, { status: 503 }) : image(bytes)));
    await expect(prepareRelease(dir, "write", failing))
      .rejects.toThrow("Image download failed for /wp-content/uploads/synthetic-second.png");
    expect(failing.waits).toEqual([1000, 5000, 5000]);
    expect(readFileSync(join(dir, "release.json"), "utf8")).toBe("previous release");
    expect(await prepareRelease(dir, "dry-run", env())).toMatchObject({ imagesAlreadyCached: 1, imagesToFetch: 1 });
    const working = env(() => image(bytes));
    await prepareRelease(dir, "write", working);
    expect(working.urls).toEqual([SECOND]);
    expect(Object.keys(json(join(dir, "release.json")).media)).toHaveLength(2);
  });

  test("a release that the site build would refuse never replaces the previous one", async () => {
    for (const extra of [{ title: 123 }, { excerpt: undefined }, { categories: null }, { path: "/%0aHeader/" }]) {
      const dir = releaseDirOf(record(1, "/", extra));
      writeFileSync(join(dir, "release.json"), "previous release");
      await expect(prepareRelease(dir, "write", env())).rejects.toThrow();
      expect(readFileSync(join(dir, "release.json"), "utf8")).toBe("previous release");
    }
  });

  test("a damaged approval or review is refused", async () => {
    const dir = releaseDir();
    const path = join(dir, "approval.json");
    const bytes = readFileSync(path);
    bytes[bytes.indexOf("Approved")] = 0xff;
    writeFileSync(path, bytes);
    await expect(prepareRelease(dir, "write", env())).rejects.toThrow("approval.json");
    expect(existsSync(join(dir, "release.json"))).toBe(false);
  });

  test("a review or approval that changes during the downloads stops the release", async () => {
    const bytes = await png();
    for (const [file, text] of [["review.json", "{}"], ["approval.json", "{}"]] as const) {
      const dir = releaseDir(SOURCE);
      const changing = env(() => {
        writeFileSync(join(dir, file), text);
        return image(bytes);
      });
      await expect(prepareRelease(dir, "write", changing)).rejects.toThrow("changed while the release was prepared");
      expect(existsSync(join(dir, "release.json"))).toBe(false);
    }
  });

  test("missing and oversized sources are skipped, reported and never followed", async () => {
    const big = "https://gascompsuperlock.com/wp-content/uploads/landing-big.png";
    const dir = releaseDir(SOURCE, SECOND);
    const bytes = await png();
    const environment = env((url) => {
      if (url === SECOND) return new Response(null, { status: 301, headers: { location: "/" } });
      if (url === big) return new Response("oversized", { headers: { "content-length": "12000001" } });
      return image(bytes);
    });
    environment.landingImages = [big];
    expect(await prepareRelease(dir, "write", environment)).toMatchObject({ images: 3, imagesSkipped: 2 });
    expect(environment.urls).toEqual([SOURCE, SECOND, big]);
    expect(Object.keys(json(join(dir, "release.json")).media)).toEqual([SOURCE]);
    expect(json(join(dir, "media-skipped.json")))
      .toEqual([{ url: SECOND, reason: "source-missing" }, { url: big, reason: "over-12-mb" }]);
  });

  test("landing copy must match the snapshot", async () => {
    const dir = releaseDir();
    writeFileSync(join(dir, "release.json"), "previous release");
    await expect(prepareRelease(dir, "dry-run", { ...env(), landingImages: null }))
      .rejects.toThrow("Landing source mismatches:");
    expect(readFileSync(join(dir, "release.json"), "utf8")).toBe("previous release");
  });
});
