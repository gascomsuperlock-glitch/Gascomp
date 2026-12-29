import "server-only";
import { isCatalogFilePath } from "@/features/catalog/model/catalog-files";
import { byteRange } from "@/shared/lib/byte-range";
import { privateFileInfo, readPrivateFile } from "@/shared/storage/private-files";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", webm: "video/webm" };
const missing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

// Serves uploaded catalog media to everyone. A file never changes under its name, so browsers may keep it.
export async function catalogFileResponse(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!isCatalogFilePath(path)) return missing();
  try {
    const key = `catalog/${path}`;
    const info = await privateFileInfo(key);
    if (!info) return missing();
    const { size } = info;
    const headers = new Headers({
      "Content-Type": TYPES[path.slice(path.lastIndexOf(".") + 1)], "Content-Length": String(size), "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") return new Response(null, { headers });
    const range = byteRange(request.headers.has("if-range") ? null : request.headers.get("range"), size);
    if (range === "unsatisfiable") {
      headers.set("Content-Range", `bytes */${size}`);
      headers.set("Content-Length", "0");
      return new Response(null, { status: 416, headers });
    }
    const body = await readPrivateFile(key, size, range, request.signal);
    if (!body) return missing();
    if (!range) return new Response(body, { headers });
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    return new Response(body, { status: 206, headers });
  } catch (error) {
    console.error("Catalog file read failed", { code: (error as NodeJS.ErrnoException)?.code });
    return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
