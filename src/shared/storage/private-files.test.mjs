import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
  if (specifier === "@/shared/lib/data-service") return { url: new URL("../lib/data-service.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "./private-files") return { url: new URL(`./private-files.ts${new URL(context.parentURL).search}`, import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
} });

const originalFolder = process.cwd();
const keys = ["GASCOMP_FILES_DIR", "GASCOMP_DATA_SERVICE", "NODE_ENV"];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
const base = await realpath(await mkdtemp(path.join(tmpdir(), "gascomp-private-")));
const app = path.join(base, "app");
const root = path.join(base, "files");
let instance = 0;
// Each import with a new query is a fresh process: no remembered result.
const start = () => import(`./public-intake.ts?${++instance}`);
const files = await import("./private-files.ts");
const build = (id) => writeFile(path.join(app, ".next", "BUILD_ID"), id);

beforeEach(async () => {
  for (const folder of [app, root]) await rm(folder, { recursive: true, force: true });
  await mkdir(path.join(app, ".next"), { recursive: true });
  process.chdir(app);
  Object.assign(process.env, { GASCOMP_FILES_DIR: root, GASCOMP_DATA_SERVICE: "mysql", NODE_ENV: "production" });
});
after(async () => {
  process.chdir(originalFolder);
  await rm(base, { recursive: true, force: true });
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
const blob = new Blob(["evidence"]);
const read = async (key, size = 8) => {
  const stream = await files.readPrivateFile(key, size, null, new AbortController().signal);
  return stream && new Response(stream).text();
};

test("files are written, read and removed under their key", async () => {
  await files.writePrivateFile("warranty/one/a.txt", blob);
  assert.equal(await read("warranty/one/a.txt"), "evidence");
  assert.deepEqual(await readdir(path.join(root, "warranty/one")), ["a.txt"]);
  await assert.rejects(read("warranty/one/a.txt", 9), /size/);
  await files.removePrivateFiles(["warranty/one/a.txt", "warranty/one/a.txt"]);
  assert.equal(await read("warranty/one/a.txt"), null);
  assert.deepEqual(await readdir(path.join(root, "warranty")), []);
});

test("folders that a deployment replaces or serves publicly are refused", async () => {
  const link = path.join(base, "link");
  await mkdir(path.join(base, "public_html"), { recursive: true });
  await symlink(path.join(base, "public_html"), link);
  for (const folder of ["", "files", app, path.join(app, "files"), path.join(base, "hbuilds/files"), path.join(base, "public_html/files"), link]) {
    process.env.GASCOMP_FILES_DIR = folder;
    await assert.rejects(files.writePrivateFile("warranty/a.txt", blob), /Private file storage/, folder);
  }
});

test("a key cannot leave its folder", async () => {
  for (const key of ["a.txt", "../a.txt", "warranty/../../a.txt", "/etc/a.txt", "warranty//a.txt", "warranty/.hidden", "warranty/a\\b"]) {
    await assert.rejects(files.writePrivateFile(key, blob), /Invalid private file key/, key);
  }
});

test("public forms open only after files from an earlier deployment are found", async () => {
  await build("build-one");
  const first = await start();
  assert.equal(await first.isPublicIntakeOpen("warranty"), false);
  assert.equal(await first.isPublicIntakeOpen("warranty"), false);
  assert.equal(await (await start()).isPublicIntakeOpen("warranty"), false, "a restart of the same build proves nothing");
  await build("build-two");
  const second = await start();
  assert.equal(await second.isPublicIntakeOpen("warranty"), true);
  assert.equal(await second.isPublicIntakeOpen("care-direct"), true);
});

test("an old process does not restore its marker after the folder is wiped", async () => {
  await build("build-one");
  const old = await start();
  await old.isPublicIntakeOpen("warranty");
  await rm(root, { recursive: true });
  assert.equal(await old.isPublicIntakeOpen("warranty"), false);
  await build("build-two");
  assert.equal(await (await start()).isPublicIntakeOpen("warranty"), false);
});

test("public forms stay closed when the folder is lost, misconfigured or the service is offline", async () => {
  await build("build-one");
  await (await start()).isPublicIntakeOpen("warranty");
  await rm(root, { recursive: true });
  await build("build-two");
  assert.equal(await (await start()).isPublicIntakeOpen("warranty"), false);
  await build("build-three");
  process.env.GASCOMP_FILES_DIR = "";
  assert.equal(await (await start()).isPublicIntakeOpen("warranty"), false);
  process.env.GASCOMP_FILES_DIR = root;
  delete process.env.GASCOMP_DATA_SERVICE;
  assert.equal(await (await start()).isPublicIntakeOpen("warranty"), false);
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  assert.equal(await (await start()).isPublicIntakeOpen("warranty"), true);
});

test("a closed form answers without reading the submission", async () => {
  await build("build-one");
  const { whenPublicIntakeOpen } = await start();
  let calls = 0;
  const route = whenPublicIntakeOpen("warranty", () => { calls++; return new Response("saved"); });
  const request = new Request("https://example.test/claims", { method: "POST", body: "private claim" });
  assert.equal((await route(request)).status, 503);
  assert.deepEqual([calls, request.bodyUsed], [0, false]);
});
