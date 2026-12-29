import "server-only";
import { randomUUID } from "node:crypto";
import { getAdminSession } from "@/features/auth/server/session";
import { CATALOG_FILE_OWNER, CATALOG_FILES_URL } from "@/features/catalog/model/catalog-files";
import { MAX_VIDEO_BYTES, videoFileError } from "@/features/catalog/model/video-source";
import { MAX_VIDEO_THUMBNAIL_BYTES, videoThumbnailFileError } from "@/features/catalog/model/video-thumbnail";
import { isMysqlService } from "@/shared/lib/data-service";
import { isSameOrigin } from "@/shared/lib/request-guard";
import { detectVideoContainer } from "@/shared/media/video-evidence";
import { filesSurvivedDeployment, writePrivateFile } from "@/shared/storage/private-files";
import { submitUploadedFiles } from "@/shared/uploads/server/uploaded-files";

type Kind = "image" | "thumbnail" | "video";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const FORM_OVERHEAD = 64 * 1024;
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm" };
const KINDS: Record<Kind, { folder: string; maxBytes: number; error: (file: File) => string | null }> = {
  image: { folder: "products", maxBytes: MAX_IMAGE_BYTES, error: (file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size > 0 && file.size <= MAX_IMAGE_BYTES ? null : "Select a JPG, PNG, or WebP image no larger than 8 MB." },
  thumbnail: { folder: "tutorial-thumbnails", maxBytes: MAX_VIDEO_THUMBNAIL_BYTES, error: videoThumbnailFileError },
  video: { folder: "products", maxBytes: MAX_VIDEO_BYTES, error: videoFileError },
};
const VIDEO_CONTAINERS: Record<string, string[]> = { "video/mp4": ["video/mp4", "video/quicktime", "video/3gpp"], "video/webm": ["video/webm", "video/x-matroska"] };

// The bytes must match the type that visitors' browsers will be told.
async function contentMatches(file: File) {
  if (file.type.startsWith("video/")) return VIDEO_CONTAINERS[file.type].includes((await detectVideoContainer(file))?.mimeType ?? "");
  const start = Buffer.from(await file.slice(0, 12).arrayBuffer()).toString("latin1");
  if (file.type === "image/jpeg") return start.startsWith("\xff\xd8\xff");
  if (file.type === "image/png") return start.startsWith("\x89PNG\r\n\x1a\n");
  return start.startsWith("RIFF") && start.slice(8, 12) === "WEBP";
}

async function store(kind: Kind, form: FormData) {
  const { folder, error } = KINDS[kind];
  const productId = form.get("productId");
  const file = form.get("file");
  if (typeof productId !== "string" || !CATALOG_FILE_OWNER.test(productId) || !(file instanceof File)) return { status: 400, body: { error: "Invalid upload request." } };
  const invalid = error(file);
  if (invalid) return { status: 400, body: { error: invalid } };
  if (!await contentMatches(file)) return { status: 400, body: { error: "The file content does not match its type. Export it again, then retry." } };
  const storagePath = `${folder}/${productId}/${randomUUID()}.${EXTENSIONS[file.type]}`;
  await writePrivateFile(`catalog/${storagePath}`, file);
  return { status: 200, body: { success: true, storagePath, publicUrl: CATALOG_FILES_URL + storagePath } };
}

export async function handleCatalogUpload(request: Request, kind: Kind) {
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  if (!isSameOrigin(request)) return reply({ error: "The upload request origin is not allowed." }, 403);
  if (!(await getAdminSession())) return reply({ error: "Your session expired. Sign in again in another tab, then retry." }, 401);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return reply({ error: "The upload request must contain form data." }, 415);
  const { maxBytes } = KINDS[kind];
  if (Number(request.headers.get("content-length")) > maxBytes + FORM_OVERHEAD) return reply({ error: "The file is too large." }, 413);
  try {
    if (!isMysqlService() || !await filesSurvivedDeployment()) return reply({ error: "File storage is not ready. Uploads open after the next deployment." }, 503);
    let form: FormData;
    try { form = await request.formData(); } catch { return reply({ error: "The upload was interrupted. Retry the upload." }, 400); }
    const { status, body } = await submitUploadedFiles(`catalog-${kind}`, form, ["file"], maxBytes, (complete) => store(kind, complete));
    return reply(body, status);
  } catch (error) {
    console.error("Catalog upload failed", { kind, code: (error as NodeJS.ErrnoException)?.code });
    return reply({ error: "The file could not be stored. Retry when the connection recovers." }, 503);
  }
}
