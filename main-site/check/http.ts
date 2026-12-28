// HTTP transport for the checkers. Redirects are never followed and no proxy is taken from the
// environment; checks receive the transport as a parameter so tests can replace it.

import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

/** Largest body the checkers keep (a page is far smaller; this only bounds a hostile server). */
export const MAX_BODY = 32 * 1024 * 1024;

export type HttpRequest = {
  method: "GET" | "HEAD";
  url: string;
  accept: string | null;
  /** Covers the whole exchange, body included. */
  timeoutMs: number;
};

export type HttpResponse = {
  status: number;
  headers: [name: string, value: string][];
  /** Empty for HEAD. */
  body: Buffer;
};

export type Transport = (request: HttpRequest) => Promise<HttpResponse>;

/** Header value by case-insensitive name; repeated headers are joined with ", " like `Headers.get`. */
export function header(response: HttpResponse, name: string): string | null {
  const wanted = name.toLowerCase();
  const values = response.headers.filter(([key]) => key.toLowerCase() === wanted).map(([, value]) => value);
  return values.length ? values.join(", ") : null;
}

export const httpTransport: Transport = ({ method, url, accept, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const target = new URL(url);
    const send = target.protocol === "https:" ? httpsRequest : httpRequest;
    const outgoing = send(target, { method, headers: { accept: accept ?? "*/*", "user-agent": "main-site-check" } });
    const fail = (error: Error): void => {
      clearTimeout(timer);
      reject(error);
      outgoing.destroy();
    };
    const timer = setTimeout(() => fail(new Error(`timeout after ${timeoutMs} ms`)), timeoutMs);
    outgoing.on("error", fail);
    outgoing.on("response", (incoming) => {
      const headers: [string, string][] = [];
      for (let i = 0; i + 1 < incoming.rawHeaders.length; i += 2) {
        const value = incoming.rawHeaders[i + 1]!;
        // Values outside visible ASCII are not usable as locations or policies.
        if (/^[\t\x20-\x7e]*$/.test(value)) headers.push([incoming.rawHeaders[i]!.toLowerCase(), value]);
      }
      const chunks: Buffer[] = [];
      let size = 0;
      const done = (): void => {
        clearTimeout(timer);
        resolve({ status: incoming.statusCode ?? 0, headers, body: Buffer.concat(chunks).subarray(0, MAX_BODY) });
      };
      incoming.on("data", (chunk: Buffer) => {
        if (method === "HEAD") return;
        chunks.push(chunk);
        size += chunk.length;
        if (size >= MAX_BODY) {
          done();
          outgoing.destroy();
        }
      });
      incoming.on("error", fail);
      incoming.on("aborted", () => fail(new Error("response ended early")));
      incoming.on("end", () => {
        if (method === "GET" && !incoming.complete) fail(new Error("response ended early"));
        else done();
      });
    });
    outgoing.end();
  });
