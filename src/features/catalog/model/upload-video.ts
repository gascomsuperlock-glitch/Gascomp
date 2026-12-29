import { uploadCatalogFile } from "./upload-catalog-file";
import { videoFileError } from "./video-source";
import { videoThumbnailFileError } from "./video-thumbnail";

export async function uploadVideo(file: File, productId: string, signal: AbortSignal, onProgress: (percent: number) => void): Promise<{ videoUrl: string; storagePath: string }> {
  const invalid = videoFileError(file);
  if (invalid) throw new Error(invalid);
  const { publicUrl, storagePath } = await uploadCatalogFile("/admin/videos/upload", file, productId, signal, onProgress);
  return { videoUrl: publicUrl, storagePath };
}

export async function uploadVideoThumbnail(blob: Blob, productId: string, signal: AbortSignal, onProgress: (percent: number) => void): Promise<{ thumbnailUrl: string; thumbnailStoragePath: string }> {
  const invalid = videoThumbnailFileError(blob);
  if (invalid) throw new Error(invalid);
  const { publicUrl, storagePath } = await uploadCatalogFile("/admin/videos/thumbnail-upload", new File([blob], "thumbnail", { type: blob.type }), productId, signal, onProgress);
  return { thumbnailUrl: publicUrl, thumbnailStoragePath: storagePath };
}
