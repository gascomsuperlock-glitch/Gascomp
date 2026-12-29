import type { SiteContent } from "./types";
import { getVideoUrl, parseVideoSource } from "./video-source";

export function assertContent(content: SiteContent) {
  if (!content || !Array.isArray(content.products) || content.products.length > 5000) throw new Error("Content data is invalid.");
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const product of content.products) {
    if (!product.id || !product.slug || !product.sku || !product.name) throw new Error("A product is missing required identity fields.");
    if (ids.has(product.id) || slugs.has(product.slug)) throw new Error("A product ID or URL is duplicated.");
    if (product.images.length > 6 || product.videos.length > 50 || product.faqs.length > 100) throw new Error(`Content for ${product.sku} exceeds the allowed limits.`);
    for (const video of product.videos) {
      const url = getVideoUrl(video);
      if (url && !parseVideoSource(url)) throw new Error(`A tutorial for ${product.sku} has an unsupported video URL.`);
    }
    ids.add(product.id);
    slugs.add(product.slug);
  }
}
