import { afterEach, describe, expect, test } from "bun:test";
import { createServer, type Server } from "node:net";
import { header, type HttpRequest, httpTransport, MAX_BODY } from "./http";

const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

/** A loopback server that answers every connection with the same bytes. */
async function serve(reply: string | Buffer | null, seen: string[] = []): Promise<string> {
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", (data) => {
      seen.push(data.toString("latin1"));
      if (reply !== null) socket.end(reply);
    });
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  return `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/a`;
}

const answer = (status: string, headers: string, body = "", length = body.length) =>
  `HTTP/1.1 ${status}\r\n${headers}Content-Length: ${length}\r\nConnection: close\r\n\r\n${body}`;
const get = (url: string, more: Partial<HttpRequest> = {}) =>
  httpTransport({ method: "GET", url, accept: null, timeoutMs: 5_000, ...more });

describe("httpTransport", () => {
  test("does not follow redirects", async () => {
    const seen: string[] = [];
    const response = await get(await serve(answer("308 Permanent Redirect", "Location: /next/\r\n"), seen), { accept: "text/html" });
    expect(response.status).toBe(308);
    expect(header(response, "Location")).toBe("/next/");
    expect(seen.length).toBe(1);
    expect(seen[0]).toStartWith("GET /a HTTP/1.1\r\n");
    expect(seen[0]?.toLowerCase()).toContain("accept: text/html");
  });

  test("returns HTTP errors as responses and joins repeated headers", async () => {
    const response = await get(await serve(answer("404 Not Found", "X-A: 1\r\nX-A: 2\r\n", "no")));
    expect([response.status, response.body.toString(), header(response, "x-a")]).toEqual([404, "no", "1, 2"]);
  });

  test("HEAD reads no body", async () => {
    const seen: string[] = [];
    const response = await get(await serve(answer("200 OK", "", "", 10), seen), { method: "HEAD" });
    expect([response.status, response.body.length]).toEqual([200, 0]);
    expect(seen[0]).toStartWith("HEAD ");
  });

  test("caps the body", async () => {
    const reply = Buffer.concat([
      Buffer.from(answer("200 OK", "", "", MAX_BODY + 1024)),
      Buffer.alloc(MAX_BODY + 1024, "a"),
    ]);
    expect((await get(await serve(reply))).body.length).toBe(MAX_BODY);
  });

  test("fails on a silent server, a short body and a refused connection", async () => {
    expect(get(await serve(null), { timeoutMs: 200 })).rejects.toThrow("timeout");
    expect(get(await serve(answer("200 OK", "", "abc", 10)), { timeoutMs: 2_000 })).rejects.toThrow();
    const url = await serve("");
    await new Promise((closed) => servers.pop()!.close(closed));
    expect(get(url)).rejects.toThrow();
  });

  test("the timeout covers a body that stalls", async () => {
    const server = createServer((socket) => {
      socket.on("error", () => {});
      socket.once("data", () => socket.write("HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\nabc"));
    });
    servers.push(server);
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    expect(get(`http://127.0.0.1:${port}/`, { timeoutMs: 300 })).rejects.toThrow();
  });

  test("ignores a proxy from the environment", async () => {
    const before = process.env.HTTP_PROXY;
    process.env.HTTP_PROXY = "http://127.0.0.1:1";
    try {
      expect((await get(await serve(answer("200 OK", "")))).status).toBe(200);
    } finally {
      if (before === undefined) delete process.env.HTTP_PROXY;
      else process.env.HTTP_PROXY = before;
    }
  });
});
