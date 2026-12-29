import { catalogFilePath, shortCatalogFileUrl } from "./catalog-files";
import { jsonArray, text } from "./product-mappers";
import type { Product, ProductAttribute } from "./types";
import { getVideoUrl } from "./video-source";

const optional = (value: unknown) => text(value) || undefined;
const fileUrl = (value: unknown) => shortCatalogFileUrl(text(value));
const attributes = (value: unknown) => jsonArray<ProductAttribute>(value).map((item) => ({ name: text(item?.name), value: text(item?.value) }));

// The only shape in which a product is stored: known fields in a fixed order, so two versions can be
// compared as text and nothing else from the browser reaches the database.
export function toStoredProduct(product: Product): Product {
  const { source } = product;
  const everPublished = product.everPublished === true || product.published === true;
  const archived = product.archived === true && everPublished;
  return JSON.parse(JSON.stringify({
    id: text(product.id), slug: text(product.slug), sku: text(product.sku), name: text(product.name), model: text(product.model), description: text(product.description),
    tone: product.tone === "navy" || product.tone === "green" ? product.tone : "orange",
    published: product.published === true && !archived, archived, everPublished,
    attributes: attributes(product.attributes),
    source: source?.provider === "duoke" || source?.provider === "warehouse-xlsx" ? { provider: source.provider, productId: text(source.productId), storeId: optional(source.storeId), syncedAt: optional(source.syncedAt) } : undefined,
    variations: jsonArray<Product["variations"][number]>(product.variations).map((item) => ({ id: text(item.id), name: text(item.name), sku: text(item.sku), sourceId: optional(item.sourceId), attributes: attributes(item.attributes) })),
    images: jsonArray<Product["images"][number]>(product.images).map((item) => ({ id: text(item.id), name: text(item.name), url: fileUrl(item.url), storagePath: catalogFilePath(fileUrl(item.url)), alt: text(item.alt), variationId: optional(item.variationId), isPrimary: item.isPrimary === true })),
    videos: jsonArray<Product["videos"][number]>(product.videos).map((item) => {
      const url = fileUrl(getVideoUrl(item));
      const thumbnailUrl = optional(fileUrl(item.thumbnailUrl));
      return { id: text(item.id), title: text(item.title), description: text(item.description), youtubeUrl: url, videoUrl: url, storagePath: catalogFilePath(url), thumbnailUrl, thumbnailStoragePath: catalogFilePath(thumbnailUrl), duration: text(item.duration) };
    }),
    issues: jsonArray<Product["issues"][number]>(product.issues).map((item) => ({ id: text(item.id), title: text(item.title), summary: text(item.summary), steps: jsonArray<unknown>(item.steps).map((step) => text(step)), warning: optional(item.warning) })),
    faqs: jsonArray<Product["faqs"][number]>(product.faqs).map((item) => ({ id: text(item.id), question: text(item.question), answer: text(item.answer) })),
  })) as Product;
}

export const productFiles = (product: Product) => [
  ...product.images.map((image) => image.storagePath),
  ...product.videos.flatMap((video) => [video.storagePath, video.thumbnailStoragePath]),
].filter((path): path is string => Boolean(path));
