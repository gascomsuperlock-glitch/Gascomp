// Command line of the output checkers: `ledger`, `parity`, `hardening` and `verify`.

import { isAbsolute, join } from "node:path";
import { atomicWrite, errorMessage, readJson } from "../lib/io";
import { buildLedger, writeLedger } from "./build";
import { runHardening } from "./hardening";
import { checkBase } from "./host";
import { httpTransport, type Transport } from "./http";
import { runParity } from "./parity";
import { compareTrees, describeDiff, isSame } from "./verify";

export const USAGE = `usage: main-site ledger [--data-dir <dir>] [--out <dir>] [--write]
       main-site parity --base <url> [--limit N] [--only rea|rest] [--report <file>] [--allow-host <host>] [--data-dir <dir>]
       main-site hardening --base <url> [--report <file>] [--allow-host <host>]
       main-site verify --reference <dir> --actual <dir>`;

export type Env = Readonly<Record<string, string | undefined>>;
export type Log = (text: string) => void;

// Plain concatenation, so the reported path is the one the user typed.
const absolute = (path: string): string => isAbsolute(path) ? path : `${process.cwd()}/${path}`;

/** Data directory: `--data-dir`, then `GASCOMP_MAIN_SITE_DATA_DIR`, then `.data/main-site` under the cwd. */
const dataDirectory = (explicit: string | undefined, env: Env): string =>
  absolute(explicit ?? (env.GASCOMP_MAIN_SITE_DATA_DIR || ".data/main-site"));

/** Parses `--flag value` pairs for the listed flags (and bare flags in `switches`). */
function parseFlags(args: string[], valued: string[], switches: string[] = [], strict = false): Map<string, string> {
  const found = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!;
    if (switches.includes(flag)) {
      found.set(flag, "");
    } else if (valued.includes(flag)) {
      const value = args[++i];
      if (value === undefined || (strict && (!value || value.startsWith("--")))) throw new Error(`${flag} needs a value`);
      found.set(flag, value);
    } else {
      throw new Error(`Unknown argument ${flag}`);
    }
  }
  return found;
}

function required(flags: Map<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined) throw new Error(`${name} is required`);
  return value;
}

function emit(summary: unknown, report: string | undefined, log: Log): void {
  const text = `${JSON.stringify(summary, null, 2)}\n`;
  if (report !== undefined) {
    try {
      atomicWrite(absolute(report), text);
    } catch (error) {
      throw new Error(`Cannot write report ${report}: ${errorMessage(error)}`);
    }
  }
  log(text);
}

function ledgerCommand(args: string[], env: Env, log: Log): number {
  const flags = parseFlags(args, ["--data-dir", "--out"], ["--write"]);
  const dataDir = dataDirectory(flags.get("--data-dir"), env);
  const { ledger, counts } = buildLedger(dataDir, new Date());
  const write = flags.has("--write");
  const flagOut = flags.get("--out");
  const out = flagOut === undefined ? undefined : absolute(flagOut);
  if (write) {
    const target = out ?? dataDir;
    try {
      writeLedger(target, ledger);
    } catch (error) {
      throw new Error(`Cannot write ledger in ${target}: ${errorMessage(error)}`);
    }
  }
  log(JSON.stringify({ dataDir, mode: write ? "write" : "dry-run", out: write ? out : undefined, ...counts }, null, 2));
  return 0;
}

async function parityCommand(args: string[], env: Env, transport: Transport, log: Log): Promise<number> {
  const flags = parseFlags(args, ["--base", "--limit", "--only", "--report", "--allow-host", "--data-dir"]);
  const base = required(flags, "--base");
  const only = flags.get("--only") ?? null;
  if (only !== null && only !== "rea" && only !== "rest") throw new Error("--only must be rea or rest");
  const text = flags.get("--limit")?.trim();
  let limit: number | null = null;
  if (text !== undefined) {
    limit = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(text) ? Number(text) : 0;
    if (!Number.isInteger(limit) || limit < 1 || limit >= 9e15) throw new Error("--limit must be a positive integer");
  }
  const allowHost = flags.get("--allow-host") ?? null;
  checkBase(base, allowHost);
  const dir = dataDirectory(flags.get("--data-dir"), env);
  const ledger = readJson(join(dir, "ledger.json"));
  const release = readJson(join(dir, "release.json"));
  const summary = await runParity({ base, limit, only, allowHost }, ledger, release, transport);
  emit(summary, flags.get("--report"), log);
  return summary.failed > 0 ? 1 : 0;
}

async function hardeningCommand(args: string[], env: Env, transport: Transport, log: Log): Promise<number> {
  const flags = parseFlags(args, ["--base", "--allow-host", "--report"], [], true);
  const summary = await runHardening({
    base: required(flags, "--base"),
    allowHost: flags.get("--allow-host") ?? null,
    leadsEnabled: env.GASCOMP_MAIN_SITE_LEADS_ENABLED === "true",
  }, transport);
  emit(summary, flags.get("--report"), log);
  return summary.failed > 0 ? 1 : 0;
}

function verifyCommand(args: string[], log: Log): number {
  const flags = parseFlags(args, ["--reference", "--actual"], [], true);
  const reference = required(flags, "--reference");
  const actual = required(flags, "--actual");
  const diff = compareTrees(reference, actual);
  log(describeDiff(diff, reference, actual));
  return isSame(diff) ? 0 : 1;
}

/** Runs one command line. Resolves to 0 when every check passed, 1 when some failed; throws when it cannot run. */
export async function run(args: string[], env: Env, transport: Transport, log: Log): Promise<number> {
  const [command, ...rest] = args;
  switch (command) {
    case undefined:
      throw new Error(USAGE);
    case "ledger":
      return ledgerCommand(rest, env, log);
    case "parity":
      return parityCommand(rest, env, transport, log);
    case "hardening":
      return hardeningCommand(rest, env, transport, log);
    case "verify":
      return verifyCommand(rest, log);
    default:
      throw new Error(`Unknown command ${command}\n${USAGE}`);
  }
}

export async function runCheck(args: string[]): Promise<number> {
  try {
    return await run(args, process.env, httpTransport, (text) => console.log(text));
  } catch (error) {
    console.error(errorMessage(error));
    return 1;
  }
}
