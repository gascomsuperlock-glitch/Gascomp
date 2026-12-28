// Static assets copied into every build.

import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";

/** Declares the cascade layers before any rule, so their order never depends on the sources. */
const CSS_PRELUDE = "@layer base, ui, components, sections, fx;\n";

/** Concatenated in this order, which is also the cascade order within a layer. */
const CSS_SOURCES = ["tokens", "base", "ui", "chrome", "catalog", "prose", "sections", "effects"]
  .map((name) => `main-site/assets/${name}.css`);

/** Output path to source path, relative to the repository root. */
const COPIES: ReadonlyArray<readonly [target: string, source: string]> = [
  ["assets/site.js", "main-site/assets/site.js"],
  ["assets/img/hero-home-1280.webp", "main-site/assets/img/hero-home-1280.webp"],
  ["assets/img/hero-home-1873.webp", "main-site/assets/img/hero-home-1873.webp"],
  ["assets/fonts/manrope-latin.woff2", "public/fonts/manrope-latin.woff2"],
  ["assets/fonts/raleway-latin.woff2", "public/fonts/raleway-latin.woff2"],
  ["gascomp-logo.png", "public/gascomp-logo.png"],
  ["favicon.ico", "src/app/favicon.ico"],
  ["icon.svg", "src/app/icon.svg"],
];

/**
 * Real path of a regular file below `root`. Symlinks and anything resolving outside `root` are
 * refused, so a planted link cannot publish an unrelated file.
 */
export function regularFileWithin(root: string, relative: string): string {
  const path = join(root, relative);
  if (!lstatSync(path).isFile()) throw new Error(`${path} is not a regular file (symlinks are refused)`);
  const base = realpathSync(root);
  const real = realpathSync(path);
  if (!real.startsWith(base.endsWith(sep) ? base : base + sep)) throw new Error(`${path} resolves outside ${base}`);
  return real;
}

/** Read every asset from the repository; fails with the list of missing sources. */
export function loadAssets(repo: string): Map<string, Buffer> {
  const missing = [...CSS_SOURCES, ...COPIES.map(([, source]) => source)].filter((source) => !existsSync(join(repo, source)));
  if (missing.length)
    throw new Error(`Asset sources not found under ${repo} (use --repo <repository root>): ${missing.join(", ")}`);
  const read = (source: string): Buffer => readFileSync(regularFileWithin(repo, source));
  const css = CSS_SOURCES.flatMap((source, i) => [Buffer.from(i ? "\n" : CSS_PRELUDE), read(source)]);
  return new Map([["assets/site.css", Buffer.concat(css)], ...COPIES.map(([target, source]) => [target, read(source)] as const)]);
}
