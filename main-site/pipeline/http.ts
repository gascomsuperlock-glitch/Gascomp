// HTTP transport of the exporter and the image mirror. Tests inject their own, so they never
// touch the network.

export type Request = { headers?: Readonly<Record<string, string>>; timeoutMs: number };

/**
 * One GET request. Redirects are never followed (a 3xx answer is returned as is), HTTP error
 * statuses are responses rather than errors, and `timeoutMs` also covers reading the body.
 */
export type Transport = (url: string, request: Request) => Promise<Response>;

export const fetchTransport: Transport = async (url, { headers, timeoutMs }) => {
  // `fetch` also reads local schemes such as file: and data:, which must never be reachable.
  if (!/^https?:\/\//i.test(url)) throw new Error("Only HTTP sources are allowed");
  return fetch(url, {
    redirect: "manual",
    headers: { ...headers, "user-agent": "gs-pipeline/0.1" },
    signal: AbortSignal.timeout(timeoutMs),
  });
};

/** Read a body completely, failing with `limitMessage` once it exceeds `limit` bytes. */
export async function readLimited(response: Response, limit: number, limitMessage: string): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the stream, so an oversized body is not downloaded further.
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) throw new Error(limitMessage);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
