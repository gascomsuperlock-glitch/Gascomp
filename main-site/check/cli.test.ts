import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Env, run } from "./cli";
import type { Transport } from "./http";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "check-cli-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const never: Transport = async () => {
  throw new Error("no request expected");
};
async function call(args: string[], transport: Transport = never, env: Env = {}) {
  const output: string[] = [];
  const code = await run(args, env, transport, (text) => output.push(text));
  return { code, output };
}
const base = ["--base", "http://127.0.0.1:3200"];

describe("run", () => {
  test("rejects bad arguments before any request", async () => {
    for (const [args, message] of [
      [[], "usage: main-site"],
      [["nothing"], "Unknown command nothing"],
      [["hardening"], "--base is required"],
      [["hardening", "--base", "--report", "x"], "--base needs a value"],
      [["hardening", "toString", "x"], "Unknown argument toString"],
      [["parity", "--base"], "--base needs a value"],
      [["parity", ...base, "--only", "x"], "--only"],
      [["parity", ...base, "--limit", "0"], "--limit"],
      [["parity", ...base, "--limit", "1.5"], "--limit"],
      [["parity", ...base, "--limit", "0x10"], "--limit"],
      [["parity", "--base", "https://gascompsuperlock.com"], "Refusing"],
      [["verify", "--actual", "x"], "--reference is required"],
    ] as [string[], string][]) {
      expect(call(args)).rejects.toThrow(message);
    }
  });

  test("hardening writes exactly its output to a private report", async () => {
    const report = join(dir, "report.json");
    writeFileSync(report, "old");
    chmodSync(report, 0o644);
    const transport: Transport = async ({ url }) => ({
      status: new URL(url).pathname === "/" ? 200 : 404,
      headers: [["x-content-type-options", "nosniff"], ["x-frame-options", "DENY"],
        ["referrer-policy", "no-referrer"], ["content-security-policy", "default-src 'self'"]],
      body: Buffer.alloc(0),
    });
    const env = { GASCOMP_MAIN_SITE_LEADS_ENABLED: "true" };
    const { code, output } = await call(["hardening", ...base, "--report", report], transport, env);
    expect(code).toBe(0);
    expect(output.length).toBe(1);
    expect(JSON.parse(output[0]!).total).toBe(21);
    expect(readFileSync(report, "utf8")).toBe(output[0]!);
    expect(statSync(report).mode & 0o777).toBe(0o600);
  });

  test("parity reads ledger and release and exits 1 on failures", async () => {
    writeFileSync(join(dir, "ledger.json"),
      JSON.stringify({ rows: [{ name: "a", source: "rea", requested: { path: "/halo/", query: "" } }] }));
    writeFileSync(join(dir, "release.json"),
      JSON.stringify({ records: [{ id: 1, kind: "page", path: "/halo/", title: "Halo" }] }));
    const ok: Transport = async () => ({
      status: 200, headers: [["content-type", "text/html"]], body: Buffer.from("<link rel=canonical href=/halo/>"),
    });
    const bad: Transport = async () => ({ status: 404, headers: [], body: Buffer.alloc(0) });
    expect((await call(["parity", ...base, "--data-dir", dir], ok)).code).toBe(0);
    expect((await call(["parity", ...base, "--data-dir", dir], bad)).code).toBe(1);
    expect((await call(["parity", ...base, "--only", "rest"], bad, { GASCOMP_MAIN_SITE_DATA_DIR: dir })).code).toBe(0);
    expect(call(["parity", ...base, "--data-dir", join(dir, "none")])).rejects.toThrow("ledger.json");
  });

  test("ledger is a dry run unless --write, which goes to --out", async () => {
    const data = join(dir, "data");
    const out = join(dir, "out");
    mkdirSync(join(data, "rea"), { recursive: true });
    writeFileSync(join(data, "rea/a.json"), "{}");
    const args = ["ledger", "--data-dir", data, "--out", out];
    const dry = await call(args);
    expect(existsSync(out)).toBe(false);
    expect(JSON.parse(dry.output[0]!)).toEqual({ dataDir: data, mode: "dry-run", rea: 1, rest: 0, withLimitations: 1 });
    const written = await call([...args, "--write"]);
    expect(JSON.parse(written.output[0]!)).toMatchObject({ mode: "write", out });
    expect(statSync(join(out, "ledger.json")).mode & 0o777).toBe(0o600);
    expect(existsSync(join(data, "ledger.json"))).toBe(false);
  });

  test("verify exits 0 only for identical trees", async () => {
    for (const name of ["a", "b"]) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, "index.html"), "same");
    }
    const args = ["verify", "--reference", join(dir, "a"), "--actual", join(dir, "b")];
    expect((await call(args)).code).toBe(0);
    writeFileSync(join(dir, "b/index.html"), "other");
    const changed = await call(args);
    expect(changed.code).toBe(1);
    expect(changed.output[0]).toContain("1 changed");
  });
});
