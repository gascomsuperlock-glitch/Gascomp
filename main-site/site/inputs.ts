// Route inputs and the routing manifest of a release.

import type { BuildConfig, MainSiteIndex } from "../core/release";
import { buildManifest } from "../routes/build";
import type { RouteInputs, RouteManifest } from "../routes/manifest";
import { legacyUploadRules } from "../routes/media";
import type { PagePlan } from "./pages";

/** Files of the build that are never public addresses. */
export const HIDDEN_FILES = String.raw`^/(?:routes\.json|\.gs-site-build)$`;

/** Assemble the routing data from the release and the planned pages. */
export function routeInputs(index: MainSiteIndex, config: BuildConfig, plans: readonly PagePlan[]): RouteInputs {
  const { release } = index;
  const paginated = new Map<string, number>();
  // Numbered pages of a path come in ascending order, so the last one is the page count.
  for (const { path, variant } of plans) if (typeof variant === "number") paginated.set(path, variant);
  const paths = (wanted: "plain" | "all") => plans.filter(({ variant }) => variant === wanted).map(({ path }) => path);
  return {
    apexHost: new URL(config.origin).hostname,
    pages: paths("plain"),
    ids: new Map(release.records.filter(({ id }) => id >= 0).map(({ id, path }) => [id, path])),
    redirects: new Map(Object.entries(release.redirects)),
    retired: release.retired,
    legacyUploads: legacyUploadRules(release.media).map(({ pattern, target }) => [pattern, target]),
    paginated,
    searchable: paths("all"),
    indexable: config.indexable,
  };
}

/** The manifest plus a rule that hides the build's own files from the host and the preview alike. */
export function siteManifest(inputs: RouteInputs): RouteManifest {
  const manifest = buildManifest(inputs);
  const at = manifest.rules.findIndex((rule) => rule.section === "TrailingSlash");
  manifest.rules.splice(at < 0 ? manifest.rules.length : at, 0, {
    section: "Blocked",
    host: null,
    pattern: HIDDEN_FILES,
    ignore_case: true,
    unless: null,
    direct: false,
    query: null,
    requires_file: null,
    action: "NotFound",
  });
  return manifest;
}
