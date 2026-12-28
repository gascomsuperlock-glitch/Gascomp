import { describe, expect, test } from "bun:test";
import { HARDENING_PATHS, type HardeningOptions, LEADS_DISABLED_PATHS, probePaths, runHardening } from "./hardening";
import type { HttpRequest, HttpResponse, Transport } from "./http";

const SECURITY: [string, string][] = [
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "no-referrer"],
  ["content-security-policy", "default-src 'self'"],
];
const options = (more: Partial<HardeningOptions> = {}): HardeningOptions =>
  ({ base: "http://127.0.0.1:3200", allowHost: null, leadsEnabled: false, ...more });
const reply = (status: number, headers: [string, string][] = []): HttpResponse =>
  ({ status, headers, body: Buffer.alloc(0) });
const pathOf = (request: HttpRequest) => new URL(request.url).pathname;
const passing: Transport = async (request) => pathOf(request) === "/" ? reply(200, SECURITY) : reply(404);
/** Passes everywhere except `path`, which gets `response`. */
const except = (path: string, response: HttpResponse): Transport =>
  async (request) => pathOf(request) === path ? response : passing(request);

describe("runHardening", () => {
  test("probes every path in order with HEAD", async () => {
    const calls: HttpRequest[] = [];
    const summary = await runHardening(options(), (request) => {
      calls.push(request);
      return passing(request);
    });
    expect(calls.map(pathOf)).toEqual([...HARDENING_PATHS, ...LEADS_DISABLED_PATHS, "/"]);
    expect(calls.every((call) => call.method === "HEAD" && call.timeoutMs === 10_000)).toBe(true);
    expect(summary).toEqual({ total: 25, passed: 25, failed: 0, failures: [] });
    expect(probePaths(true).length).toBe(21);
  });

  test("a publicly available dump fails", async () => {
    const summary = await runHardening(options(), except("/probe-backup.sql", reply(200)));
    expect(summary.failures).toEqual([{ path: "/probe-backup.sql", status: 200, reason: "Expected status 404 or 410" }]);
  });

  test("an external redirect fails whatever the status", async () => {
    for (const status of [302, 404, 410]) {
      const response = reply(status, [["location", "//elsewhere.example.test/"]]);
      const summary = await runHardening(options(), except("/load.php", response));
      expect(summary.failed).toBe(1);
      expect(summary.failures[0]?.reason).toContain("another origin");
    }
  });

  test("the home page needs status 200 and each security header", async () => {
    for (const [missing] of SECURITY) {
      const headers = SECURITY.filter(([name]) => name !== missing);
      const summary = await runHardening(options(), except("/", reply(200, headers)));
      expect(summary.failures[0]?.reason.toLowerCase()).toBe(`missing security header ${missing}`);
    }
    const wrong: [string, string][] = [["x-content-type-options", "invalid"], ...SECURITY.slice(1)];
    const summary = await runHardening(options(), except("/", reply(404, wrong)));
    expect(summary.failures[0]?.reason).toBe("Expected status 200; X-Content-Type-Options must be nosniff");
  });

  test("a server that refuses HEAD fails and is never sent a GET", async () => {
    const methods: string[] = [];
    const transport = except(HARDENING_PATHS[0]!, reply(405));
    const summary = await runHardening(options(), (request) => {
      methods.push(request.method);
      return transport(request);
    });
    expect(summary.failures).toMatchObject([{ path: HARDENING_PATHS[0], status: 405 }]);
    expect(new Set(methods)).toEqual(new Set(["HEAD"]));
  });

  test("production and unapproved hosts are refused before requesting", async () => {
    const never: Transport = async () => {
      throw new Error("must not request");
    };
    const host = "bantuan.gascompsuperlock.com";
    expect(runHardening(options({ base: `https://${host}.`, allowHost: host }), never)).rejects.toThrow("Refusing");
    expect(runHardening(options({ base: "https://uji.example.test" }), never)).rejects.toThrow("non-local");
    const allowed = options({ base: "https://uji.example.test", allowHost: "uji.example.test" });
    expect((await runHardening(allowed, passing)).failed).toBe(0);
  });

  test("request failures are counted and checking continues", async () => {
    const summary = await runHardening(options(), async () => {
      throw new Error("Synthetic timeout");
    });
    expect(summary.failed).toBe(summary.total);
    expect(summary.failures[0]).toMatchObject({ status: null, reason: "Request failed: Synthetic timeout" });
  });

  test("follows exactly one same-origin trailing-slash redirect", async () => {
    const seen: string[] = [];
    const site: Transport = async (request) => {
      const path = pathOf(request);
      seen.push(path);
      if (path === "/") return reply(200, SECURITY);
      const file = path.slice(path.lastIndexOf("/") + 1).includes(".");
      if ((!path.endsWith("/") && !file) || path === "/.git/config") return reply(308, [["location", `${path}/`]]);
      return reply(410);
    };
    expect((await runHardening(options(), site)).failed).toBe(0);
    expect(seen).toContain("/.git/config/");
    const elsewhere: Transport = async (request) =>
      pathOf(request) === "/.git/config" ? reply(308, [["location", "/"]]) : site(request);
    expect((await runHardening(options(), elsewhere)).failures).toMatchObject([{ path: "/.git/config", status: 308 }]);
  });
});
