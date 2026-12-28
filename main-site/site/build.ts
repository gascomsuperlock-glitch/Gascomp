// Build the static site in a scratch directory and swap it into place.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { MainSiteIndex, type BuildConfig } from "../core/release";
import { errorMessage } from "../lib/io";
import { toHtaccess } from "../routes/htaccess";
import { validateManifest } from "../routes/manifest";
import { isLocalMedia } from "../routes/media";
import { loadAssets, regularFileWithin } from "./assets";
import { robots, sitemap } from "./discovery";
import { routeInputs, siteManifest } from "./inputs";
import { errorPages, pageFile, planPages, renderPage } from "./pages";

/** Marks a directory as output of this tool, which makes it replaceable. */
export const MARKER = ".gs-site-build";
export const ROUTES_FILE = "routes.json";

export type BuildOptions = {
  /** Directory with `release.json` and `media/`. */
  data: string;
  out: string;
  /** Repository root, where the asset sources live. */
  repo: string;
  config: BuildConfig;
};

export type BuildReport = { htmlFiles: number; files: number; bytes: number; mediaFiles: number; seconds: number };

/** Fails unless `out` is missing, empty or an earlier build. */
export function checkOutDir(out: string): void {
  const meta = lstatSync(out, { throwIfNoEntry: false });
  if (!meta) return;
  if (!meta.isDirectory()) throw new Error(`Refusing to replace ${out}: it is not a plain directory`);
  if (readdirSync(out).length && !lstatSync(join(out, MARKER), { throwIfNoEntry: false })?.isFile())
    throw new Error(`Refusing to replace ${out}: it is not empty and has no ${MARKER} marker, so it was not made by this tool`);
}

/** Files below one root; every path may be written once and cannot leave the root. */
export class Tree {
  readonly #written = new Set<string>();
  constructor(readonly root: string) {}

  #target(relative: string): string {
    if (relative.split("/").some((part) => part === "" || part === "." || part === ".."))
      throw new Error(`Unsafe output path ${relative}`);
    if (this.#written.has(relative)) throw new Error(`Two pages map to the same output file ${relative}`);
    this.#written.add(relative);
    const path = join(this.root, relative);
    mkdirSync(dirname(path), { recursive: true });
    return path;
  }

  put(relative: string, bytes: string | Uint8Array): void {
    writeFileSync(this.#target(relative), bytes);
  }

  copy(relative: string, source: string): void {
    copyFileSync(source, this.#target(relative));
  }
}

/** Created exclusively, so only directories made by this run are ever deleted. */
function createScratchDir(parent: string, name: string, kind: "tmp" | "old"): string {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const path = join(parent, `.${name}.${kind}-${process.pid}-${attempt}`);
    try {
      mkdirSync(path);
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error(`Cannot allocate a scratch directory beside ${parent}`);
}

function writeMedia(tree: Tree, media: Readonly<Record<string, string>>, directory: string): number {
  const targets = new Set(Object.values(media));
  for (const target of targets) {
    if (!isLocalMedia(target)) throw new Error(`Invalid local media path ${target}`);
    const file = basename(target);
    if (!lstatSync(join(directory, file), { throwIfNoEntry: false }))
      throw new Error(`Missing media file ${file} (listed in release.media): ${join(directory, file)}`);
    let source: string;
    try {
      source = regularFileWithin(directory, file);
    } catch (error) {
      throw new Error(`Media file ${file}: ${errorMessage(error)}`);
    }
    tree.copy(target.slice(1), source);
  }
  return targets.size;
}

function writeSite(options: BuildOptions, index: MainSiteIndex, root: string): number {
  const { config } = options;
  const tree = new Tree(root);
  const plans = planPages(index);
  for (const plan of plans) tree.put(pageFile(plan.path, plan.variant), renderPage(index, config, plan));
  for (const { file, html } of errorPages(index, config)) tree.put(file, html);
  tree.put("sitemap.xml", sitemap(index, config));
  tree.put("robots.txt", robots(config));
  const mediaFiles = writeMedia(tree, index.release.media, join(options.data, "media"));
  for (const [target, bytes] of loadAssets(options.repo)) tree.put(target, bytes);

  const manifest = siteManifest(routeInputs(index, config, plans));
  const problems = validateManifest(manifest);
  if (problems.length) throw new Error(`Invalid route manifest:\n${problems.join("\n")}`);
  tree.put(ROUTES_FILE, JSON.stringify(manifest, null, 2));
  tree.put(".htaccess", toHtaccess(manifest));
  tree.put(MARKER, "Output of gs-site build. Safe to replace.\n");
  return mediaFiles;
}

function measure(out: string): Pick<BuildReport, "files" | "htmlFiles" | "bytes"> {
  const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory());
  return {
    files: files.length,
    htmlFiles: files.filter(({ name }) => name.endsWith(".html")).length,
    bytes: files.reduce((sum, entry) => sum + statSync(join(entry.parentPath, entry.name)).size, 0),
  };
}

/** Move the finished build into place; the previous build is restored when that fails. */
function swap(temp: string, out: string): void {
  checkOutDir(out);
  if (!existsSync(out)) return renameSync(temp, out);
  const old = createScratchDir(dirname(out), basename(out), "old");
  try {
    // Renaming onto the empty directory just made replaces it.
    renameSync(out, old);
  } catch (error) {
    rmdirSync(old);
    throw error;
  }
  try {
    renameSync(temp, out);
  } catch (error) {
    renameSync(old, out);
    throw error;
  }
  try {
    rmSync(old, { recursive: true, force: true });
  } catch (error) {
    // The new build is already in place, so this is not a failed build.
    console.error(`Could not remove the previous build ${old}: ${errorMessage(error)}`);
  }
}

export function buildSite(options: BuildOptions): BuildReport {
  const started = performance.now();
  const name = basename(options.out);
  if (!name || name === "." || name === "..") throw new Error("--out must name a directory");
  mkdirSync(dirname(options.out), { recursive: true });
  const parent = realpathSync(dirname(options.out));
  const out = join(parent, name);
  checkOutDir(out);
  // Everything is read through the checked real paths, so the build cannot replace its own input.
  const [data, repo] = [options.data, options.repo].map((input) => {
    const real = realpathSync(input);
    if (real === out || real.startsWith(out + sep)) throw new Error(`--out ${out} contains the input ${real}`);
    return real;
  }) as [string, string];
  const index = MainSiteIndex.load(data);
  const temp = createScratchDir(parent, name, "tmp");
  let mediaFiles: number;
  try {
    mediaFiles = writeSite({ ...options, data, repo }, index, temp);
    swap(temp, out);
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    throw error;
  }
  return { ...measure(out), mediaFiles, seconds: (performance.now() - started) / 1000 };
}
