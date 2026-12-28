// Command line of the content pipeline. Every command prints a one-line JSON summary.

import { resolve } from "node:path";
import { dataDirFromEnv } from "../core/release";
import { errorMessage } from "../lib/io";
import { exportPublic, type Sleep } from "./export";
import { writeFixture } from "./fixture";
import { fetchTransport, type Transport } from "./http";
import { prepareRelease, recordApproval, type ReleaseMode } from "./release";
import { dryRun, finalize, writeTriage } from "./triage";

const USAGE = `Usage: main-site <command> [options]
  export [--write]                                   read the public WordPress source into snapshot.json
  triage [--write | --finalize [--replace]]          propose or finalize review decisions
  approve --digest <sha256> --quote <words> [--replace]  record the owner approval
  release [--review-template | --write]              prepare release.json (dry run by default)
  fixture --out <absolute dir> [--replace]           write the synthetic fixture release
The data directory is GASCOMP_MAIN_SITE_DATA_DIR or .data/main-site.`;

/** Everything a run needs from the outside world. */
export type Context = {
  /** Directory with the pipeline files. */
  directory: string;
  transport: Transport;
  sleep: Sleep;
  out: (line: string) => void;
  err: (line: string) => void;
};

class UsageError extends Error {}

function flags(args: string[], allowed: string[]): Set<string> {
  const seen = new Set<string>();
  for (const arg of args) {
    if (!allowed.includes(arg) || seen.has(arg)) throw new UsageError();
    seen.add(arg);
  }
  return seen;
}

/** Options that take a value are given once; `--replace` is a switch. */
function options(args: string[], valued: string[], message: string) {
  const values = new Map<string, string>();
  let replace = 0;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const value = args[i + 1];
    if (arg === "--replace") replace++;
    else if (valued.includes(arg) && !values.has(arg) && value !== undefined) {
      values.set(arg, value);
      i++;
    } else throw new Error(message);
  }
  return { values, replace };
}

const COMMANDS: Readonly<Record<string, (args: string[], context: Context) => unknown>> = {
  async export(args, { directory, transport, sleep }) {
    const write = flags(args, ["--write"]).has("--write");
    try {
      return await exportPublic(directory, write, transport, sleep);
    } catch {
      throw new Error("Public export failed; the existing snapshot was preserved. Check source availability and import limits.");
    }
  },
  async triage(args, { directory }) {
    const given = flags(args, ["--write", "--finalize", "--replace"]);
    const [write, final, replace] = ["--write", "--finalize", "--replace"].map((flag) => given.has(flag));
    if ((write && final) || (replace && !final)) throw new UsageError();
    try {
      return await (final ? finalize(directory, replace!) : write ? writeTriage(directory) : dryRun(directory));
    } catch (error) {
      throw new Error(`Triage failed: ${errorMessage(error)}`);
    }
  },
  approve(args, { directory }) {
    const message = "Use --digest <sha256> --quote <owner words> [--replace]";
    const { values, replace } = options(args, ["--digest", "--quote"], message);
    if (replace > 1) throw new Error(message);
    return recordApproval(directory, values.get("--digest") ?? "", values.get("--quote") ?? "", replace === 1);
  },
  async release(args, { directory, transport, sleep }) {
    const mode: ReleaseMode | null = args.length === 0 ? "dry-run"
      : args.length > 1 ? null
      : args[0] === "--review-template" ? "review-template"
      : args[0] === "--write" ? "write"
      : null;
    if (mode === null) throw new Error("Use --review-template, --write, or no arguments for dry run");
    try {
      return await prepareRelease(directory, mode, { transport, sleep, landingImages: null });
    } catch (error) {
      throw new Error(`Release preparation failed: ${errorMessage(error)}. The previous release was preserved.`);
    }
  },
  fixture(args, { directory }) {
    const message = "--out <absolute dir> is required";
    const { values, replace } = options(args, ["--out"], message);
    const out = values.get("--out");
    if (out === undefined) throw new Error(message);
    return writeFixture(out, replace > 0, resolve(directory));
  },
};

/** Run one command and resolve to the process exit code. */
export async function run(args: string[], context: Context): Promise<number> {
  const [command = "", ...rest] = args;
  if (["--help", "-h", "help"].includes(command)) {
    context.out(USAGE);
    return 0;
  }
  try {
    if (!Object.hasOwn(COMMANDS, command)) throw new UsageError();
    context.out(JSON.stringify(await COMMANDS[command]!(rest, context)));
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      context.err(USAGE);
      return 2;
    }
    context.err(errorMessage(error));
    return 1;
  }
}

export const runPipeline = (args: string[]): Promise<number> =>
  run(args, {
    directory: dataDirFromEnv(),
    transport: fetchTransport,
    sleep: (milliseconds) => Bun.sleep(milliseconds),
    out: (line) => void process.stdout.write(`${line}\n`),
    err: (line) => void process.stderr.write(`${line}\n`),
  });
