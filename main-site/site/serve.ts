// Local preview of a built site. Every request goes through the manifest stored in the build
// (`routes.json`), so the preview answers like the generated `.htaccess`.

import { readFileSync, realpathSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { join, sep } from "node:path";
import { errorMessage, readJson } from "../lib/io";
import { type RouteManifest, validateManifest } from "../routes/manifest";
import { resolve, type Decision } from "../routes/resolve";

const ROUTES_FILE = "routes.json";
/** Bookkeeping files of a build, never served. */
const PRIVATE = new Set([ROUTES_FILE, ".gs-site-build"]);
/** Host names of a preview server; they stand in for the apex host. */
const LOCAL_HOSTS = new Set(["", "127.0.0.1", "localhost", "[::1]", "::1", "0.0.0.0"]);

export type PreviewResponse = {
  status: number;
  headers: [name: string, value: string][];
  /** Sent for `GET`, withheld by the server for `HEAD`. */
  body: Buffer;
};

export type Site = {
  manifest: RouteManifest;
  /** `url` is the raw request target (`/path?query`). */
  handle(method: string, host: string, url: string): PreviewResponse;
};

export type Preview = { server: Server; port: number; close(): Promise<void> };

/** Host name of a `Host` header: lowercase, port removed. */
export function hostName(header: string): string {
  const host = header.trim().toLowerCase();
  const literal = host.startsWith("[") ? host.indexOf("]") : -1;
  return literal < 0 ? host.replace(/:[0-9]+$/, "") : host.slice(0, literal + 1);
}

function plain(status: number, text: string): PreviewResponse {
  return {
    status,
    headers: [["Content-Type", "text/plain; charset=utf-8"], ["X-Content-Type-Options", "nosniff"]],
    body: Buffer.from(text),
  };
}

/** Open a build directory and read its routing manifest. */
export function openSite(dir: string): Site {
  let root: string;
  let manifest: RouteManifest;
  try {
    root = realpathSync.native(dir);
    manifest = readJson(join(root, ROUTES_FILE)) as RouteManifest;
    const problems = Array.isArray(manifest?.rules) && Array.isArray(manifest.headers) && manifest.error_pages
      ? validateManifest(manifest) : ["Invalid routing manifest"];
    if (problems[0]) throw new Error(problems[0]);
  } catch (error) {
    throw new Error(`${errorMessage(error)} (is ${dir} a site build?)`);
  }

  /** Real path of a regular file inside the root that may be served, or null. */
  function safeFile(file: string): string | null {
    if (/[\\\0]/.test(file) || file.startsWith("/") || file.split("/").includes("..")) return null;
    try {
      const real = realpathSync.native(join(root, file));
      if (!real.startsWith(root + sep) || !statSync(real).isFile()) return null;
      // Compare the real name too: a symlink or a case-insensitive disk may spell it differently.
      return PRIVATE.has(file) || PRIVATE.has(real.slice(root.length + 1).toLowerCase()) ? null : real;
    } catch {
      return null;
    }
  }

  function respond(decision: Decision): PreviewResponse {
    const headers = decision.headers.map(({ name, value }): [string, string] => [name, value]);
    if (decision.type === "redirect") {
      // A header cannot carry other characters; such a target is left out.
      if (/^[\t\x20-\x7e]*$/.test(decision.location)) headers.push(["Location", decision.location]);
      return { status: decision.status, headers, body: Buffer.alloc(0) };
    }
    const file = safeFile(decision.file);
    if (file !== null) {
      try {
        return { status: decision.status, headers, body: readFileSync(file) };
      } catch {
        // Unreadable: answered like a missing error page below.
      }
    }
    return plain(decision.status >= 400 ? decision.status : 404, "Not found\n");
  }

  return {
    manifest,
    handle(method, host, url) {
      if (method !== "GET" && method !== "HEAD") {
        const response = plain(405, "Method not allowed\n");
        response.headers.push(["Allow", "GET, HEAD"]);
        return response;
      }
      const target = url.split("#", 1)[0]!;
      if (!target.startsWith("/")) return plain(400, "Bad request\n");
      const mark = target.indexOf("?");
      const name = hostName(host);
      const request = {
        host: LOCAL_HOSTS.has(name) ? manifest.apex_host : name,
        path: mark < 0 ? target : target.slice(0, mark),
        query: mark < 0 ? "" : target.slice(mark + 1),
      };
      return respond(resolve(manifest, request, (file) => safeFile(file) !== null));
    },
  };
}

/** Open `dir` and listen on `host:port` (port 0 picks a free one). */
export async function startPreview(dir: string, host: string, port: number): Promise<Preview> {
  const site = openSite(dir);

  function answer(method: string, host: string, url: string): PreviewResponse {
    const response = site.handle(method, host, url);
    process.stderr.write(`${method} ${url} -> ${response.status}\n`);
    response.headers.push(["Content-Length", String(response.body.length)]);
    return response;
  }

  const server = createServer((request: IncomingMessage, reply: ServerResponse) => {
    const { status, headers, body } = answer(request.method ?? "", request.headers.host ?? "", request.url ?? "");
    reply.writeHead(status, Object.fromEntries(headers));
    reply.end(request.method === "HEAD" ? undefined : body);
  });

  // The parser rejects targets such as `*` or `blog` and unknown methods; they still get the
  // same answer as any other request.
  server.on("clientError", (error: Error & { rawPacket?: Buffer }, socket: Socket) => {
    const head = error.rawPacket?.toString("latin1") ?? "";
    const line = /^([!-~]+) ([!-~]+) HTTP\/1\.[01]\r\n/.exec(head);
    const response = line
      ? answer(line[1]!, /\r\nhost:([^\r\n]*)/i.exec(head)?.[1] ?? "", line[2]!)
      : plain(400, "Bad request\n");
    const lines = [...response.headers, ["Connection", "close"]].map(([name, value]) => `${name}: ${value}\r\n`);
    socket.write(`HTTP/1.1 ${response.status} \r\n${lines.join("")}\r\n`);
    socket.end(line?.[1] === "HEAD" ? "" : response.body);
  });

  const address = host.replace(/^\[(.*)\]$/, "$1");
  await new Promise<void>((done, fail) => {
    server.once("error", (error) => fail(new Error(`Cannot listen on ${host}:${port}: ${error.message}`)));
    server.listen(port, address, done);
  });
  return {
    server,
    port: (server.address() as AddressInfo).port,
    close: () => new Promise<void>((done) => {
      server.close(() => done());
      server.closeAllConnections();
    }),
  };
}
