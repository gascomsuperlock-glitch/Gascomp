// Target validation shared by the parity and hardening checks. Production hosts can never be opted in.

const PRODUCTION_HOSTS = [
  "gascompsuperlock.com",
  "www.gascompsuperlock.com",
  "support.gascompsuperlock.com",
  "bantuan.gascompsuperlock.com",
  // Other live sites on the same hosting account.
  "gc-technology.gascompsuperlock.com",
  "zengxin-technology.gascompsuperlock.com",
];
const LOCAL_HOSTS = ["127.0.0.1", "localhost"];

const normalizeHost = (host: string): string => host.toLowerCase().replace(/\.+$/, "");

/** Production hosts cannot be opted in; other remote hosts require an exact `--allow-host` match. */
export function checkHost(hostname: string, allowHost: string | null): void {
  const host = normalizeHost(hostname);
  if (PRODUCTION_HOSTS.includes(host)) throw new Error(`Refusing to send requests to ${host}`);
  if (!LOCAL_HOSTS.includes(host) && (allowHost === null || normalizeHost(allowHost) !== host))
    throw new Error(`Refusing non-local host ${host}; pass --allow-host ${host} to allow it`);
}

/** Validates the target before any request is sent and returns its origin. */
export function checkBase(base: string, allowHost: string | null): string {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error("Invalid --base URL");
  }
  checkHost(url.hostname, allowHost);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("--base must be http or https");
  return url.origin;
}
