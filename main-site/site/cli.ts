// `build` and `serve`.

import { parseArgs } from "node:util";
import { configFromEnv, dataDirFromEnv } from "../core/release";
import { errorMessage } from "../lib/io";
import { buildSite } from "./build";
import { startPreview } from "./serve";

export const USAGE = `Usage:
  main-site build --out <dir> [--data <dir>] [--repo <dir>]
  main-site serve --dir <out> [--port 3250] [--host 127.0.0.1]

build  writes the static site to --out (replaced atomically; only directories made by
       this tool are replaced). --data defaults to $GASCOMP_MAIN_SITE_DATA_DIR or
       .data/main-site; --repo (default: current directory) is where the asset sources live.
serve  previews a built site locally using the routing manifest in <out>/routes.json.
`;

export type Command =
  | { type: "build"; data: string; out: string; repo: string }
  | { type: "serve"; dir: string; host: string; port: number }
  | { type: "help" };

const string = { type: "string" } as const;
const help = { type: "boolean", short: "h" } as const;

function options<T extends Record<string, typeof string | typeof help>>(args: string[], spec: T) {
  try {
    return parseArgs({ args, options: spec, strict: true, allowPositionals: false }).values;
  } catch (error) {
    throw new Error(`${errorMessage(error)}\n\n${USAGE}`);
  }
}

export function parse([command, ...rest]: string[]): Command {
  if (command === "build") {
    const values = options(rest, { data: string, out: string, repo: string, help });
    if (values.help) return { type: "help" };
    if (!values.out) throw new Error("build needs --out <dir>");
    return { type: "build", data: values.data ?? dataDirFromEnv(), out: values.out, repo: values.repo ?? "." };
  }
  if (command === "serve") {
    const values = options(rest, { dir: string, host: string, port: string, help });
    if (values.help) return { type: "help" };
    if (!values.dir) throw new Error("serve needs --dir <out>");
    const port = values.port ?? "3250";
    if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Error(`Invalid port ${port}`);
    return { type: "serve", dir: values.dir, host: values.host ?? "127.0.0.1", port: Number(port) };
  }
  throw new Error(`Unknown command ${command}\n\n${USAGE}`);
}

export async function runSite(args: string[]): Promise<number> {
  try {
    const command = parse(args);
    if (command.type === "help") {
      process.stdout.write(USAGE);
    } else if (command.type === "build") {
      const report = buildSite({ ...command, config: configFromEnv() });
      console.log(`Built ${command.out} (${report.htmlFiles} HTML files, ${report.files} files, ${report.bytes} bytes, ` +
        `${report.mediaFiles} media) in ${report.seconds.toFixed(2)}s`);
    } else {
      // The open server keeps the process alive after this function returns.
      const preview = await startPreview(command.dir, command.host, command.port);
      console.error(`Serving ${command.dir} at http://${command.host}:${preview.port}/`);
    }
    return 0;
  } catch (error) {
    console.error(`main-site: ${errorMessage(error)}`);
    return 1;
  }
}
