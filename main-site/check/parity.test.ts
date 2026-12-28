import { describe, expect, test } from "bun:test";
import type { HttpRequest, Transport } from "./http";
import { type ParityOptions, runParity } from "./parity";

const release = {
  records: [{ id: 1, kind: "page", path: "/halo/", title: "Halo Dunia", categories: [] }],
  retired: [],
  redirects: {},
};
const live = (path: string, status: number, location?: string) => ({
  source: "rea", requested: { path, query: "" }, chain: [{ status, location }],
  finalUrl: `https://gascompsuperlock.com${location ? "/" : path}`,
});
const ledger = {
  rows: [
    { name: "page-halo", ...live("/halo/", 200) },
    { name: "probe-tag", ...live("/tag/x/", 200) },
    { name: "probe-none", ...live("/nope/", 301, "https://gascompsuperlock.com/") },
    { name: "page-1", source: "rest", requested: { path: "/halo/" } },
  ],
};
const options = (more: Partial<ParityOptions> = {}): ParityOptions =>
  ({ base: "http://127.0.0.1:3200", limit: null, only: null, allowHost: null, ...more });
const reply = (status: number, headers: [string, string][] = [], body = "") =>
  ({ status, headers, body: Buffer.from(body) });
const html = (body: string) => reply(200, [["content-type", "text/html"]], body);

function site(calls: HttpRequest[] = []): Transport {
  return async (request) => {
    calls.push(request);
    const path = new URL(request.url).pathname;
    if (path === "/halo/")
      return html(`<title>Halo Dunia | Situs</title><link rel="canonical" href="http://127.0.0.1:3200/halo/">`);
    if (path === "/tag/x/") return reply(308, [["location", "/blog/"]]);
    return html("<title>x</title>"); // wrong on purpose
  };
}

describe("runParity", () => {
  test("counts rules and lists failures and live deltas", async () => {
    const calls: HttpRequest[] = [];
    const summary = await runParity(options(), ledger, release, site(calls));
    expect([summary.total, summary.passed, summary.failed]).toEqual([4, 3, 1]);
    expect(Object.keys(summary.rules)).toEqual(["record", "tag-author", "unknown"]);
    expect(summary.rules.record).toEqual({ passed: 2, failed: 0 });
    expect(summary.failures[0]).toMatchObject({
      name: "probe-none", expected: { rule: "unknown" }, observed: { status: 200, location: null, title: "x" },
    });
    expect(summary.liveDeltas.map((delta) => delta.name)).toEqual(["probe-tag", "probe-none"]);
    expect(calls.every((call) => call.method === "GET" && call.url.startsWith("http://127.0.0.1:3200/"))).toBe(true);
  });

  test("only and limit narrow the rows", async () => {
    expect((await runParity(options({ only: "rest" }), ledger, release, site())).total).toBe(1);
    expect((await runParity(options({ limit: 2 }), ledger, release, site())).total).toBe(2);
  });

  test("a request failure is a failed row", async () => {
    const summary = await runParity(options(), ledger, release, async () => {
      throw new Error("boom");
    });
    expect(summary.failed).toBe(4);
    expect(summary.failures[0]).toMatchObject({ differences: ["request failed: boom"], observed: {} });
  });

  test("a path that leaves the base origin is not requested", async () => {
    const calls: HttpRequest[] = [];
    const rows = [{ name: "x", source: "rea", requested: { path: "//evil.example/", query: "" } }];
    const summary = await runParity(options(), { rows }, release, site(calls));
    expect(calls).toEqual([]);
    expect(summary.failures[0]?.differences).toEqual(["request failed: path leaves the base origin"]);
  });

  test("refused hosts fail before any request", async () => {
    const calls: HttpRequest[] = [];
    const base = "https://support.gascompsuperlock.com";
    expect(runParity(options({ base, allowHost: "support.gascompsuperlock.com" }), ledger, release, site(calls)))
      .rejects.toThrow("Refusing to send");
    expect(calls).toEqual([]);
  });

  test("failures are capped at fifty but all counted", async () => {
    const rows = Array.from({ length: 60 }, (_, n) => ({ name: `r${n}`, requested: { path: "/halo/" } }));
    const summary = await runParity(options(), { rows }, release, async () => reply(500));
    expect([summary.failed, summary.failures.length]).toEqual([60, 50]);
  });
});
