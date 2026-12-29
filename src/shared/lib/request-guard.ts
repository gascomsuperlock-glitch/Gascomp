// Route Handlers do not receive Server Actions' automatic origin check.
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  try {
    const parsed = new URL(origin ?? "");
    return ["http:", "https:"].includes(parsed.protocol) && parsed.origin === origin && parsed.host === (request.headers.get("host") ?? new URL(request.url).host);
  } catch { return false; }
}

// Also accepts the configured public address, for a proxy that does not pass on the original host.
export function isTrustedOrigin(request: Request) {
  if (isSameOrigin(request)) return true;
  try { return new URL(process.env.GASCOMP_PUBLIC_BASE_URL ?? "").origin === request.headers.get("origin"); } catch { return false; }
}
