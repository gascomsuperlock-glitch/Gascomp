import "server-only";
import { BlockList, isIP } from "node:net";
import { headers } from "next/headers";
import { hashCareToken } from "./password";

export async function shouldLimitCareAttempts(): Promise<boolean> {
  if (process.env.NODE_ENV !== "development") return true;
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return !(url.origin === origin && url.host === requestHeaders.get("host")
      && ["http:", "https:"].includes(url.protocol)
      && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  } catch { return true; }
}

export async function isCareSameOrigin(): Promise<boolean> {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  const host = requestHeaders.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

const INTERNAL = new BlockList();
for (const [network, prefix] of [["127.0.0.0", 8], ["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["100.64.0.0", 10], ["169.254.0.0", 16]] as const) INTERNAL.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [["::1", 128], ["fc00::", 7], ["fe80::", 10]] as const) INTERNAL.addSubnet(network, prefix, "ipv6");
let reported = false;

// Returns null when the proxy does not pass on who the visitor is: an internal address is shared by
// everyone, so it must not count as one visitor.
export async function careRequestIpKey(): Promise<string | null> {
  const requestHeaders = await headers();
  // The reverse proxy must append/overwrite X-Forwarded-For; use its final hop.
  const ip = requestHeaders.get("x-forwarded-for")?.split(",").at(-1)?.trim().replace(/^::ffff:(?=\d+\.)/i, "") ?? "";
  const family = isIP(ip);
  if (family && !INTERNAL.check(ip, family === 6 ? "ipv6" : "ipv4")) return hashCareToken(ip);
  if (!reported) console.warn("The proxy does not pass on visitor addresses; GascompCare sign-ins share one limit.");
  reported = true;
  return null;
}
