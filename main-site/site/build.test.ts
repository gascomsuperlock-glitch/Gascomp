import { describe, expect, test } from "bun:test";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import { listFiles } from "../check/verify";
import { buildSite, checkOutDir, MARKER, Tree } from "./build";
import { FIXTURE, fixtureBuild, GOLDEN, REPO, withScratch } from "./fixture";
import { openSite } from "./serve";

type Element = DefaultTreeAdapterMap["element"];

function elements(html: string): Element[] {
  const found: Element[] = [];
  const visit = (node: DefaultTreeAdapterMap["node"]): void => {
    if ("tagName" in node) found.push(node);
    if ("childNodes" in node) node.childNodes.forEach(visit);
  };
  visit(parse(html));
  return found;
}

const attribute = (element: Element, name: string): string | null =>
  element.attrs.find((item) => item.name === name)?.value ?? null;

/** A CSS reference that stays on the site: relative, rooted, a fragment or a `data:` URI. */
const isLocalReference = (target: string): boolean =>
  /^(?:$|#|data:|(?!\/\/)[^:/?#]*(?:[/?#]|$))/.test(target.trim().replace(/^["']|["']$/g, "").trim());

test("CSS reference check", () => {
  for (const local of ["/media/a.webp", "a.webp", "../a.webp", '"/assets/f.woff2"', "'x.png'", "data:image/svg+xml;utf8,<svg/>", "#paint", "dir/a:b.png"])
    expect(isLocalReference(local), local).toBe(true);
  for (const remote of ["https://fonts.example/a.css", "http://x/y", "//cdn.example/a.css", '"https://x/y"', "ftp://x"])
    expect(isLocalReference(remote), remote).toBe(false);
});

test("fixture pages match the golden files", () => withScratch((root) => {
  const out = join(root, "site");
  buildSite(fixtureBuild(out));
  for (const file of listFiles(GOLDEN)) {
    // Run with UPDATE_GOLDEN=1 after an intended change, then review the diff.
    if (process.env.UPDATE_GOLDEN === "1") copyFileSync(join(out, file), join(GOLDEN, file));
    expect(readFileSync(join(out, file), "utf8"), file).toBe(readFileSync(join(GOLDEN, file), "utf8"));
  }
}));

test("every reference in the output leads somewhere and stays on the site", () => withScratch((root) => {
  const out = join(root, "site");
  buildSite(fixtureBuild(out));
  const site = openSite(out);
  const files = listFiles(out);
  const isFile = (url: string) => url.startsWith("/") && files.includes(url.slice(1).split(/[?#]/)[0]!);
  // Footer links for which the synthetic release has no page.
  const answered = new Set(["/data-deletion/", "/privacy-policy-2/"]);
  const problems: string[] = [];
  for (const file of files.filter((name) => name.endsWith(".html"))) {
    const html = readFileSync(join(out, file), "utf8");
    if (html.includes("/_next/") || html.includes("/wp-content/uploads/")) problems.push(`${file}: leftover of the old site`);
    let sheets = 0;
    for (const element of elements(html)) {
      const [src, srcset, href] = ["src", "srcset", "href"].map((name) => attribute(element, name));
      if (src && /^\/(?:main-media|assets)\//.test(src) && !isFile(src)) problems.push(`${file}: missing ${src}`);
      for (const candidate of srcset?.split(",") ?? [])
        if (!isFile(candidate.trim().split(/\s/)[0]!)) problems.push(`${file}: missing ${candidate}`);
      if (element.tagName === "link" && attribute(element, "rel") === "stylesheet") {
        sheets++;
        if (!isFile(href ?? "")) problems.push(`${file}: stylesheet ${href}`);
      }
      const target = href?.split("#")[0] ?? "";
      if (!/^\/(?!\/)[^?]*$/.test(target) || answered.has(target)) continue;
      answered.add(target);
      const { status } = site.handle("GET", "127.0.0.1", target);
      if (![200, 307, 308].includes(status)) problems.push(`${file}: ${target} answers ${status}`);
    }
    if (!sheets && file !== "410.html") problems.push(`${file}: no stylesheet`);
  }
  const css = readFileSync(join(out, "assets/site.css"), "utf8");
  for (const [, target = ""] of css.matchAll(/url\(([^)]*)\)|@import\s+([^;]*)/g))
    if (!isLocalReference(target)) problems.push(`site.css: ${target} leaves the site`);
  expect(css).not.toContain("@import");
  expect(problems).toEqual([]);
  expect(answered.size).toBeGreaterThan(20);
}));

describe("output directory", () => {
  test("only missing, empty or marked directories may be replaced", () => withScratch((root) => {
    const make = (name: string) => (mkdirSync(join(root, name)), join(root, name));
    checkOutDir(join(root, "missing"));
    const empty = make("empty");
    checkOutDir(empty);
    const foreign = make("foreign");
    writeFileSync(join(foreign, "notes.txt"), "keep me");
    expect(() => buildSite(fixtureBuild(foreign))).toThrow(MARKER);
    expect(readFileSync(join(foreign, "notes.txt"), "utf8")).toBe("keep me");
    writeFileSync(join(foreign, MARKER), "");
    checkOutDir(foreign);
    writeFileSync(join(root, "file"), "x");
    symlinkSync(empty, join(root, "link"));
    for (const name of ["file", "link"]) expect(() => checkOutDir(join(root, name))).toThrow("not a plain directory");
  }));

  test("a directory that contains the inputs is refused", () => withScratch((root) => {
    const out = join(root, "site");
    cpSync(FIXTURE, join(out, "data"), { recursive: true });
    writeFileSync(join(out, MARKER), "");
    for (const data of [join(out, "data"), `${root}/missing/../site/data`])
      expect(() => buildSite({ ...fixtureBuild(out), data }), data).toThrow();
    expect(existsSync(join(out, "data/release.json"))).toBe(true);
  }));

  test("a rebuild replaces the output, a failed build keeps it, and nothing else is touched", () => withScratch((root) => {
    const out = join(root, "site");
    // Directories that look like scratch directories of this very process.
    const others = ["tmp", "old"].flatMap((kind) => [0, 1, 2].map((n) => `.site.${kind}-${process.pid}-${n}`));
    for (const name of others) {
      mkdirSync(join(root, name));
      writeFileSync(join(root, name, "mine.txt"), "user data");
    }
    buildSite(fixtureBuild(out));
    writeFileSync(join(out, "stale.txt"), "old");
    buildSite(fixtureBuild(out));
    expect(existsSync(join(out, "stale.txt"))).toBe(false);

    const broken = join(root, "broken");
    mkdirSync(broken);
    copyFileSync(join(FIXTURE, "release.json"), join(broken, "release.json"));
    const before = readFileSync(join(out, "sitemap.xml"));
    expect(() => buildSite({ ...fixtureBuild(out), data: broken })).toThrow("Missing media file");
    expect(readFileSync(join(out, "sitemap.xml"))).toEqual(before);
    for (const name of others) expect(readFileSync(join(root, name, "mine.txt"), "utf8")).toBe("user data");
    expect(readdirSync(root).sort()).toEqual([...others, "broken", "site"].sort());

    const site = openSite(out);
    for (const [path, status] of [["/routes.json", 404], [`/${MARKER}`, 404], ["/.htaccess", 410]] as const)
      expect(site.handle("GET", "localhost", path).status, path).toBe(status);
  }));

  test("every output path is written once and stays inside", () => withScratch((root) => {
    const tree = new Tree(root);
    tree.put("a/index.html", "1");
    for (const path of ["a/index.html", "../evil", "/abs", "a/../b", ""]) expect(() => tree.put(path, "2"), path).toThrow();
  }));
});

test("symlinked media and assets are refused", () => withScratch((root) => {
  const data = join(root, "data");
  const secret = join(root, "secret");
  writeFileSync(secret, "TOP SECRET");
  cpSync(FIXTURE, data, { recursive: true });
  const [victim = ""] = readdirSync(join(data, "media"));
  rmSync(join(data, "media", victim));
  symlinkSync(secret, join(data, "media", victim));
  const options = fixtureBuild(join(root, "site"));
  expect(() => buildSite({ ...options, data })).toThrow(victim);
  expect(existsSync(options.out)).toBe(false);

  const repo = join(root, "repo");
  for (const path of ["main-site/assets", "public/fonts", "public/gascomp-logo.png", "src/app/favicon.ico", "src/app/icon.svg"]) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    cpSync(join(REPO, path), join(repo, path), { recursive: true });
  }
  rmSync(join(repo, "main-site/assets/base.css"));
  symlinkSync(secret, join(repo, "main-site/assets/base.css"));
  expect(() => buildSite({ ...options, repo })).toThrow("base.css");
}));
