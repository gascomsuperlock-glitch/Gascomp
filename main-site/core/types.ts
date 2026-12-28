// Release v2 data contract. JSON field names and optional fields are part of the approved
// release format: do not rename them.

export type Language = "id" | "en";
export type Kind = "page" | "post" | "product" | "guide";
export type ProductType = "simple" | "external" | (string & {});

/** Text nodes carry `text`; element nodes carry `tag` and `children`. */
export type ContentNode = {
  text?: string;
  tag?: string;
  href?: string;
  src?: string;
  alt?: string;
  children?: ContentNode[];
};

export type Category = { id: number; name: string; path: string };
/** Whole rupiah. `regular` is set only when it is higher than `amount`. */
export type Price = { amount: number; regular: number | null; currency: "IDR" };
/** `src` is the original remote URL, the key into `Release.media`. */
export type Image = { src: string; alt: string };
export type Form = { fields: { name: string; type: string; required: boolean }[] };

export type SiteRecord = {
  id: number;
  kind: Kind;
  /** Source permalink path, always with leading and trailing slash. */
  path: string;
  slug: string;
  title: string;
  /** ISO 8601 UTC timestamps; null when the source does not expose them. */
  date: string | null;
  modified: string | null;
  /** Plain text, at most 320 characters, never HTML. */
  excerpt: string;
  nodes: ContentNode[];
  forms: Form[];
  removed: Record<string, number>;
  /** Posts and guides put the featured image first; products list the gallery. */
  images: Image[];
  categories: Category[];
  productType?: ProductType;
  purchasable?: boolean;
  inStock?: boolean;
  price?: Price | null;
  /** Unvalidated: always run it through `purchaseUrl()` before rendering. */
  purchaseUrl?: string | null;
  shortNodes?: ContentNode[];
};

export type Release = {
  version: 2;
  approved: true;
  source: string;
  builtAt: string;
  approval: { reviewDigest: string; approvedAt: string };
  records: SiteRecord[];
  /** Dropped permalinks without a replacement; they answer 404 or 410. */
  retired: string[];
  /** Dropped permalink to kept record path. */
  redirects: Record<string, string>;
  /** Source image URL to `/main-media/<sha256>.webp`. */
  media: Record<string, string>;
};

export type Snapshot = {
  version: 2;
  source: string;
  exportedAt: string;
  approved: false;
  records: SiteRecord[];
};

export type ReviewDecision = {
  /** `${kind}-${id}`. */
  key: string;
  /** Digest of the record the decision was made against. */
  digest: string;
  action: "keep" | "drop";
  reason: string;
  rule: string;
  signals: string[];
  /** Only on drop: a kept record path that replaces the dropped permalink. */
  redirectTo?: string;
  /** Only on keep: ascending indexes of the top-level body nodes that are published. */
  keepNodes?: number[];
};
export type Review = { version: 2; decisions: ReviewDecision[] };
export type Approval = { reviewDigest: string; approvedAt: string; quote: string };

export type CategoryEntry = { category: Category; kind: "post" | "product"; records: SiteRecord[] };
