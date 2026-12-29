// Route Handlers do not receive Server Actions' automatic origin check.
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  try {
    const parsed = new URL(origin ?? "");
    return ["http:", "https:"].includes(parsed.protocol) && parsed.origin === origin && parsed.host === (request.headers.get("host") ?? new URL(request.url).host);
  } catch { return false; }
}
