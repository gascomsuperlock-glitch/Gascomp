import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "./cli";

const directory = mkdtempSync(join(tmpdir(), "gs-cli-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

async function call(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, {
    directory,
    transport: async () => new Response(null, { status: 500 }),
    sleep: () => {},
    out: (line) => void out.push(line),
    err: (line) => void err.push(line),
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("usage errors exit 2, help exits 0", async () => {
  for (const args of [[], ["nonsense"], ["constructor"], ["export", "--nope"], ["export", "--write", "--write"],
    ["triage", "--write", "--finalize"], ["triage", "--replace"]])
    expect(await call(...args), args.join(" ")).toMatchObject({ code: 2, out: "", err: expect.stringContaining("Usage:") });
  expect(await call("--help")).toMatchObject({ code: 0, out: expect.stringContaining("main-site <command>") });
});

test("command errors exit 1 with their message", async () => {
  const failures: [string[], string][] = [
    [["export"], "Public export failed; the existing snapshot was preserved."],
    [["triage"], "Triage failed: "],
    [["approve", "--digest"], "Use --digest <sha256> --quote <owner words> [--replace]"],
    [["approve", "--replace", "--replace"], "Use --digest"],
    [["approve"], "A SHA-256 review digest is required"],
    [["release", "--x"], "Use --review-template, --write, or no arguments for dry run"],
    [["release"], "Release preparation failed: "],
    [["fixture"], "--out <absolute dir> is required"],
    [["fixture", "--out", "relative"], "--out must be an absolute directory"],
    [["fixture", "--out", directory], "Refusing to write into"],
  ];
  for (const [args, message] of failures)
    expect(await call(...args), args.join(" ")).toMatchObject({ code: 1, out: "", err: expect.stringContaining(message) });
});

test("a success prints one JSON line", async () => {
  const other = mkdtempSync(join(tmpdir(), "gs-cli-out-"));
  try {
    expect(await call("fixture", "--out", other, "--replace")).toEqual(
      { code: 0, out: JSON.stringify({ target: other, records: 36 }), err: "" });
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});
