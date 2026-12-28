// Read-only probes of a main-site deployment. HEAD requests only; nothing is changed on the target.

import { errorMessage } from "../lib/io";
import { checkBase } from "./host";
import { header, type HttpResponse, type Transport } from "./http";

const TIMEOUT_MS = 10_000;

/** Synthetic names preserve the cleanup.php file shapes without copying site data. */
export const HARDENING_PATHS: readonly string[] = [
  "/probe-backup.sql",
  "/probe-archive-a1b2c3.zip",
  "/load.php",
  "/create_autologin_a1b2c3d4.php",
  "/.htaccess.bk",
  "/wp-content/plugins/example-plugin.1.0.0.zip",
  "/wp-config.php",
  "/xmlrpc.php",
  "/wp-login.php",
  "/wp-admin/",
  "/wp-json/wp/v2/users",
  "/wp-content/debug.log",
  "/wp-content/gascomp-site-tools.log",
  "/wp-content/uploads/",
  "/wp-content/uploads/shell.php",
  "/wp-content/uploads/x.phtml",
  "/wp-content/uploads/x.php5",
  "/.env",
  "/.git/config",
  "/.htaccess",
];
/** Extra probes that apply only while the forms (leads) feature is switched off. */
export const LEADS_DISABLED_PATHS: readonly string[] = [
  "/admin/",
  "/api/",
  "/warranty/claims/",
  "/care-direct/reports/",
];
const SECURITY_HEADERS = [
  "X-Content-Type-Options",
  "X-Frame-Options",
  "Referrer-Policy",
  "Content-Security-Policy",
];

export type HardeningOptions = {
  base: string;
  allowHost: string | null;
  /** Matches `GASCOMP_MAIN_SITE_LEADS_ENABLED` on the target (off by default). */
  leadsEnabled: boolean;
};
export type HardeningFailure = { path: string; status: number | null; reason: string };
export type HardeningSummary = { total: number; passed: number; failed: number; failures: HardeningFailure[] };

/** The probe paths in the order they are requested. */
export const probePaths = (leadsEnabled: boolean): string[] =>
  [...HARDENING_PATHS, ...(leadsEnabled ? [] : LEADS_DISABLED_PATHS), "/"];

/** Probes one path, recording the final status (when an answer arrived) and why it failed. */
async function probe(
  origin: string,
  path: string,
  transport: Transport,
  outcome: { status: number | null; reasons: string[] },
): Promise<void> {
  const url = new URL(path, origin);
  // HEAD only: a GET could transfer part of a dump. A server that refuses HEAD (405) is reported as a
  // failure and has to be checked by hand.
  const head = (target: URL): Promise<HttpResponse> =>
    transport({ method: "HEAD", url: target.href, accept: null, timeoutMs: TIMEOUT_MS });
  let response = await head(url);
  // The site redirects an unslashed path to its slashed form before answering. Follow exactly that one
  // same-origin hop so the verdict is about the final answer.
  const hop = header(response, "location");
  if (hop && [301, 308].includes(response.status)) {
    const next = new URL(hop, url);
    if (next.origin === origin && next.pathname === `${url.pathname}/` && !next.search) response = await head(next);
  }
  outcome.status = response.status;
  const location = header(response, "location");
  if (location && new URL(location, url).origin !== origin)
    outcome.reasons.push("Location points to another origin");
  if (path === "/") {
    if (response.status !== 200) outcome.reasons.push("Expected status 200");
    for (const name of SECURITY_HEADERS) {
      const value = header(response, name)?.trim();
      if (!value) outcome.reasons.push(`Missing security header ${name}`);
      else if (name === "X-Content-Type-Options" && value.toLowerCase() !== "nosniff")
        outcome.reasons.push("X-Content-Type-Options must be nosniff");
    }
  } else if (response.status !== 404 && response.status !== 410) {
    outcome.reasons.push("Expected status 404 or 410");
  }
}

/** Runs the hardening probes sequentially against `options.base`. */
export async function runHardening(options: HardeningOptions, transport: Transport): Promise<HardeningSummary> {
  const origin = checkBase(options.base, options.allowHost);
  const paths = probePaths(options.leadsEnabled);
  const summary: HardeningSummary = { total: paths.length, passed: 0, failed: 0, failures: [] };
  for (const path of paths) {
    const outcome: { status: number | null; reasons: string[] } = { status: null, reasons: [] };
    try {
      await probe(origin, path, transport, outcome);
    } catch (error) {
      outcome.reasons.push(`Request failed: ${errorMessage(error)}`);
    }
    if (!outcome.reasons.length) {
      summary.passed++;
    } else {
      summary.failed++;
      summary.failures.push({ path, status: outcome.status, reason: outcome.reasons.join("; ") });
    }
  }
  return summary;
}
