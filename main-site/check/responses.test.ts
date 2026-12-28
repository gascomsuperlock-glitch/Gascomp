import { afterEach, describe, expect, test } from "bun:test";
import { createServer, type Server } from "node:net";
import { sha256Hex } from "../lib/hash";
import { askAll } from "./responses";

const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

/** Echoes the request line in a chunked body, so raw targets can be checked. */
async function serve(): Promise<number> {
  const server = createServer((socket) => {
    socket.once("data", (data) => {
      const line = data.toString("latin1").split("\r\n")[0]!;
      socket.end("HTTP/1.1 404 Not Found\r\nDate: now\r\nX-B: 2\r\nX-A: 1\r\nTransfer-Encoding: chunked\r\n\r\n" +
        `${line.length.toString(16)}\r\n${line}\r\n0\r\n\r\n`);
    });
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  return typeof address === "object" && address ? address.port : 0;
}

describe("askAll", () => {
  test("sends raw targets and keeps probe order", async () => {
    const probes = ["/a/../b", "/c%2fd", "/e"].map((target) => ({ method: "GET", host: "example.test", target }));
    const answers = await askAll(await serve(), probes, 2);
    expect(answers.map((answer) => answer.target)).toEqual(["/a/../b", "/c%2fd", "/e"]);
    for (const answer of answers) {
      const line = `GET ${answer.target} HTTP/1.1`;
      expect(answer).toMatchObject({ status: 404, headers: ["x-a: 1", "x-b: 2"], bytes: line.length, sha256: sha256Hex(line) });
    }
  });
});
