// Command line of the main site tools: `bun --no-env-file main-site/cli.ts <command> [options]`.

import { requireBun } from "./lib/version";

/** Runs one tool with the arguments after its name and resolves to the process exit code. */
type Tool = (args: string[]) => Promise<number>;

const site = async (): Promise<Tool> => (await import("./site/cli")).runSite;
const pipeline = async (): Promise<Tool> => (await import("./pipeline/cli")).runPipeline;
const check = async (): Promise<Tool> => (await import("./check/cli")).runCheck;

const COMMANDS: Readonly<Record<string, () => Promise<Tool>>> = {
  build: site, serve: site,
  export: pipeline, triage: pipeline, approve: pipeline, release: pipeline, fixture: pipeline,
  ledger: check, parity: check, hardening: check, verify: check,
};

const USAGE = `Usage: bun --no-env-file main-site/cli.ts <command> [options]
Commands: ${Object.keys(COMMANDS).join(", ")}`;

async function main(args: string[]): Promise<number> {
  requireBun();
  const [command = ""] = args;
  if (["--help", "-h", "help"].includes(command)) {
    console.log(USAGE);
    return 0;
  }
  if (!Object.hasOwn(COMMANDS, command)) {
    console.error(USAGE);
    return 2;
  }
  return (await COMMANDS[command]!())(args);
}

process.exitCode = await main(process.argv.slice(2));
