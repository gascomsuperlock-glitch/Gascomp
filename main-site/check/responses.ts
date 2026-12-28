// Record how a preview server answers a list of raw request targets, so that two servers can be
// compared. Requests go over a plain socket: fetch would normalize targets such as `/a/../b`.

import { createHash } from "node:crypto";
import { connect } from "node:net";

export type Probe = { method: string; host: string; target: string };
export type Answer = Probe & { status: number; headers: string[]; bytes: number; sha256: string };

/** Transport details that say nothing about routing or content. */
const IGNORED = new Set(["connection", "content-length", "date", "keep-alive", "server", "transfer-encoding"]);

function dechunk(body: Buffer): Buffer {
  const parts: Buffer[] = [];
  for (let at = 0; at < body.length;) {
    const end = body.indexOf("\r\n", at);
    const size = end < 0 ? 0 : Number.parseInt(body.toString("latin1", at, end), 16);
    if (!size) break;
    parts.push(body.subarray(end + 2, end + 2 + size));
    at = end + 2 + size + 2;
  }
  return Buffer.concat(parts);
}

export function ask(port: number, probe: Probe, address = "127.0.0.1"): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = connect(port, address, () =>
      socket.write(`${probe.method} ${probe.target} HTTP/1.1\r\nHost: ${probe.host}\r\nConnection: close\r\n\r\n`));
    socket.setTimeout(10_000, () => socket.destroy(new Error(`Timeout for ${probe.target}`)));
    socket.on("data", (chunk: Buffer) => chunks.push(chunk));
    socket.on("error", reject);
    socket.on("end", () => {
      const all = Buffer.concat(chunks);
      const split = all.indexOf("\r\n\r\n");
      const [statusLine = "", ...lines] = all.toString("latin1", 0, Math.max(split, 0)).split("\r\n");
      const headers = lines.map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()] as const;
      });
      const chunked = headers.some(([name, value]) => name === "transfer-encoding" && value.toLowerCase() === "chunked");
      const rest = split < 0 ? Buffer.alloc(0) : all.subarray(split + 4);
      const body = chunked ? dechunk(rest) : rest;
      resolve({
        ...probe,
        status: Number(statusLine.split(" ")[1] ?? 0),
        headers: headers.filter(([name]) => !IGNORED.has(name)).map(([name, value]) => `${name}: ${value}`).sort(),
        bytes: body.length,
        sha256: createHash("sha256").update(body).digest("hex"),
      });
    });
  });
}

export async function askAll(port: number, probes: readonly Probe[], parallel = 8): Promise<Answer[]> {
  const answers = new Array<Answer>(probes.length);
  let next = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let i = next++; i < probes.length; i = next++) answers[i] = await ask(port, probes[i]!);
  }));
  return answers;
}
