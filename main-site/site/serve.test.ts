import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask } from "../check/responses";
import { buildManifest } from "../routes/build";
import { sampleInputs } from "../routes/test-sample";
import { hostName, openSite, type PreviewResponse, type Site, startPreview } from "./serve";

const parent = mkdtempSync(join(tmpdir(), "serve-"));
const dir = join(parent, "site");
let site: Site;

beforeAll(() => {
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(parent, "secret.txt"), "TOP SECRET");
  writeFileSync(join(parent, "index.html"), "TOP SECRET");
  for (const [file, text] of [
    ["index.html", "<h1>home</h1>"], ["404.html", "<h1>404</h1>"], ["410.html", "<h1>410</h1>"],
    ["assets/base.css", "body{}"], [".gs-site-build", "marker"], [".htaccess", "RewriteEngine On"],
    ["routes.json", JSON.stringify(buildManifest(sampleInputs({ pages: ["/"], indexable: false })))],
  ] as const) writeFileSync(join(dir, file), text);
  symlinkSync(parent, join(dir, "escape"));
  symlinkSync(join(dir, "routes.json"), join(dir, "alias.json"));
  site = openSite(dir);
});
afterAll(() => rmSync(parent, { recursive: true, force: true }));

const header = (response: PreviewResponse, name: string) =>
  response.headers.find(([key]) => key.toLowerCase() === name)?.[1];
const get = (url: string, host = "localhost") => site.handle("GET", host, url);

test("host names lose the port", () => {
  expect(hostName("127.0.0.1:3250")).toBe("127.0.0.1");
  expect(hostName("LocalHost")).toBe("localhost");
  expect(hostName("[::1]:8080")).toBe("[::1]");
  expect(hostName("www.example.com:80")).toBe("www.example.com");
});

test("serves pages, assets and errors", () => {
  const home = get("/", "127.0.0.1:3250");
  expect([home.status, home.body.toString()]).toEqual([200, "<h1>home</h1>"]);
  expect(header(home, "content-type")).toBe("text/html; charset=utf-8");
  expect(header(home, "x-robots-tag")).toBe("noindex, nofollow");
  const css = get("/assets/base.css");
  expect(header(css, "content-type")).toBe("text/css; charset=utf-8");
  expect(header(css, "cache-control")).toBe("public, max-age=3600");
  const missing = get("/tidak-ada/", "localhost:1");
  expect([missing.status, missing.body.toString()]).toEqual([404, "<h1>404</h1>"]);
  expect(get("/wp-login.php").status).toBe(410);
  const slash = get("/blog?x=1");
  expect([slash.status, header(slash, "location")]).toEqual([308, "/blog/?x=1"]);
  for (const method of ["POST", "DELETE"]) {
    const refused = site.handle(method, "localhost", "/");
    expect([refused.status, header(refused, "allow")]).toEqual([405, "GET, HEAD"]);
  }
  // A www host is not local and redirects to the apex.
  const www = get("/x/", "www.gascompsuperlock.com");
  expect([www.status, header(www, "location")]).toEqual([308, "https://gascompsuperlock.com/x/"]);
});

test("never leaves the directory or exposes bookkeeping files", () => {
  for (const path of [
    "/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/%2E%2E%2Fsecret.txt",
    "/assets/../../secret.txt", "//etc/passwd", "/escape/secret.txt", "/escape/", "/routes.json", "/ROUTES.JSON",
    "/alias.json", "/.gs-site-build", "/%2egs-site-build", "/assets%5C..%5C..%5Csecret.txt", "/index.html%00.txt",
  ]) {
    const answer = get(path);
    expect(answer.body.toString()).not.toMatch(/TOP SECRET|RewriteEngine|"rules"|marker/);
    expect([404, 410, 308]).toContain(answer.status);
  }
  expect(get("/.htaccess").status).toBe(410);
  expect(get("http://evil/").status).toBe(400);
});

test("a directory without a manifest is refused", () => {
  expect(() => openSite(join(dir, "assets"))).toThrow("routes.json");
  for (const text of ["{}", "null", "[]"]) {
    writeFileSync(join(dir, "assets/routes.json"), text);
    expect(() => openSite(join(dir, "assets")), text).toThrow("Invalid routing manifest");
  }
  rmSync(join(dir, "assets/routes.json"));
});

describe("preview server", () => {
  test("answers raw targets over a socket and logs each request", async () => {
    const log = spyOn(process.stderr, "write").mockImplementation(() => true);
    const preview = await startPreview(dir, "127.0.0.1", 0);
    try {
      expect(preview.port).toBeGreaterThan(0);
      const send = (method: string, target: string) =>
        ask(preview.port, { method, target, host: `127.0.0.1:${preview.port}` });
      const home = await send("GET", "/");
      expect([home.status, home.bytes]).toEqual([200, "<h1>home</h1>".length]);
      expect((await send("GET", "/blog")).headers).toContain("location: /blog/");
      expect((await send("GET", "/wp-login.php")).status).toBe(410);
      expect((await send("GET", "/a/%2e%2e/secret.txt")).status).toBe(404);
      const head = await send("HEAD", "/");
      expect([head.status, head.bytes]).toEqual([200, 0]);
      expect((await send("POST", "/")).status).toBe(405);
      expect((await send("GET", "/routes.json")).status).toBe(404);
      for (const target of ["blog", "*"]) {
        const bad = await send("GET", target);
        expect([bad.status, bad.bytes]).toEqual([400, "Bad request\n".length]);
        expect(bad.headers).toEqual(["content-type: text/plain; charset=utf-8", "x-content-type-options: nosniff"]);
      }
      expect(log).toHaveBeenCalledWith("GET /blog -> 308\n");
      await expect(startPreview(dir, "127.0.0.1", preview.port)).rejects.toThrow("Cannot listen on");
    } finally {
      await preview.close();
      log.mockRestore();
    }
  });
});
