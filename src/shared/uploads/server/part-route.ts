import "server-only";
import { dataServiceUnavailable, isMysqlService } from "@/shared/lib/data-service";
import { isSameOrigin } from "@/shared/lib/request-guard";
import { MAX_PARTS, PART_BYTES, UPLOAD_ID } from "../part-policy";
import { savePart } from "./part-store";

const STALLED_AFTER = 45_000;
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readPart(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    while (true) {
      const next = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Upload timed out.")), STALLED_AFTER); }),
      ]);
      clearTimeout(timer);
      if (next.done) return new Blob(chunks);
      size += next.value.byteLength;
      if (size > PART_BYTES) return null;
      chunks.push(next.value as BlobPart);
    }
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
}

// `retry` tells the browser to send the same part again. Any other error means parts are not
// accepted here, and the browser falls back to one complete submission.
export async function postUploadPart(request: Request, { params }: { params: Promise<{ uploadId: string; index: string }> }) {
  if (!isMysqlService()) return dataServiceUnavailable();
  if (!isSameOrigin(request)) return reply({ error: "This request could not be verified. Reload the page and try again." }, 403);
  const { uploadId, index } = await params;
  if (!UPLOAD_ID.test(uploadId) || !/^\d{1,3}$/.test(index) || Number(index) >= MAX_PARTS) return reply({ error: "The upload could not be processed." }, 400);
  if (!request.body || !request.headers.get("content-type")?.startsWith("application/octet-stream")) return reply({ error: "The upload could not be processed." }, 415);
  if (Number(request.headers.get("content-length")) > PART_BYTES) return reply({ error: "The upload part is too large." }, 413);
  let part: Blob | null;
  try { part = await readPart(request.body); }
  catch { return reply({ error: "The upload was interrupted.", retry: true }, 503); }
  if (!part) return reply({ error: "The upload part is too large." }, 413);
  if (!part.size) return reply({ error: "The upload was interrupted.", retry: true }, 400);
  try {
    await savePart(uploadId, Number(index), part);
    return reply({ received: part.size });
  } catch (error) {
    console.error("Upload part storage failed", { code: (error as NodeJS.ErrnoException)?.code });
    return reply({ error: "The upload was interrupted.", retry: true }, 503);
  }
}
