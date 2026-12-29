import type { SiteContent } from "./types";
import { uploadCatalogFile } from "./upload-catalog-file";

type UploadedImage = { dataUrl: string; url: string; storagePath: string };
export type ImageUploadCache = Map<string, UploadedImage>;

export async function uploadProductImages(
  content: SiteContent,
  cache: ImageUploadCache,
  upload: typeof uploadCatalogFile = uploadCatalogFile,
): Promise<SiteContent> {
  const pending = new Set(content.products.flatMap((product) => product.images
    .filter((image) => image.dataUrl?.startsWith("data:"))
    .map((image) => JSON.stringify([product.id, image.id]))));
  for (const key of cache.keys()) if (!pending.has(key)) cache.delete(key);
  const products = [];
  for (const product of content.products) {
    const images = [];
    for (const image of product.images) {
      if (!image.dataUrl?.startsWith("data:")) { images.push(image); continue; }
      const key = JSON.stringify([product.id, image.id]);
      let uploaded = cache.get(key);
      if (!uploaded || uploaded.dataUrl !== image.dataUrl) {
        const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image.dataUrl);
        if (!match) throw new Error("The product image format is not supported.");
        const bytes = Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0));
        if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error("Images must be nonempty and no larger than 8 MB.");
        const file = new File([bytes], image.name || "photo", { type: match[1] });
        const result = await upload("/admin/images/upload", file, product.id, AbortSignal.timeout(10 * 60_000), () => {});
        uploaded = { dataUrl: image.dataUrl, url: result.publicUrl, storagePath: result.storagePath };
        cache.set(key, uploaded);
      }
      images.push({ ...image, dataUrl: undefined, url: uploaded.url, storagePath: uploaded.storagePath });
    }
    products.push({ ...product, images });
  }
  return { ...content, products };
}
