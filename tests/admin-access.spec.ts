import { expect, test } from "@playwright/test";

// A layout redirect does not stop its page from rendering, so the page itself must check the session.
// Asking for the page segment alone skips the layout completely.
const pageOnly = encodeURIComponent(JSON.stringify(["", { children: ["admin", { children: ["(protected)", { children: ["__PAGE__", {}, null, "refetch"] }] }] }]));

for (const [name, headers] of [["a plain request", {}], ["a page-only request", { RSC: "1", "Next-Router-State-Tree": pageOnly }]] as const) {
  test(`the admin page sends no data without a session to ${name}`, async ({ request }) => {
    let response = await request.get("/admin", { headers, maxRedirects: 0 });
    // Next.js first redirects page data requests to a URL that carries a hash of these headers.
    const hashed = response.headers().location;
    if (hashed?.startsWith("/admin?_rsc=")) response = await request.get(hashed, { headers, maxRedirects: 0 });
    const body = await response.text();
    expect(body).not.toContain("initialTickets");
    expect(response.status() === 307 || body.includes("/admin/login")).toBe(true);
  });
}
