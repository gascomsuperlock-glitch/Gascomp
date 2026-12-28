import { describe, expect, test } from "bun:test";
import { defaultConfig, MainSiteIndex } from "../core/release";
import type { ContentNode, Release, SiteRecord } from "../core/types";
import { safeContent } from "./content";
import type { RenderCtx } from "./context";

const UPLOADS = "https://gascompsuperlock.com/wp-content/uploads";
const LOCAL = `/main-media/${"a".repeat(64)}.webp`;

const page: SiteRecord = {
  id: 1, kind: "page", path: "/info/", slug: "info", title: "Info", date: null, modified: null,
  excerpt: "", nodes: [], forms: [], removed: {}, images: [], categories: [],
};
const release: Release = {
  version: 2, approved: true, source: "https://gascompsuperlock.com", builtAt: "",
  approval: { reviewDigest: "0".repeat(64), approvedAt: "" },
  records: [page], retired: [], redirects: { "/old/": "/info/" },
  media: { [`${UPLOADS}/a.png`]: LOCAL, [`${UPLOADS}/bad.png`]: "https://evil.example/x.webp" },
};
const ctx: RenderCtx = { index: new MainSiteIndex(release), config: defaultConfig(), language: "id" };

const render = (...nodes: ContentNode[]): string => {
  const out = safeContent(ctx, nodes).value;
  return out.slice('<div class="migration-content">'.length, -"</div>".length);
};
const el = (tag: string, ...children: ContentNode[]): ContentNode => ({ tag, children });
const t = (text: string): ContentNode => ({ text });
const a = (href: string): ContentNode => ({ tag: "a", href, children: [t("x")] });
const external = (href: string) => `<a href="${href}" rel="noopener noreferrer" target="_blank">x</a>`;

describe("elements", () => {
  test("escapes text and drops everything outside the allow list", () => {
    expect(render(t(`<img src=x onerror=alert(1)> & "q"`))).toBe("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;");
    for (const tag of ["script", "style", "iframe", "svg", "div", "span", "P", "p onclick=x", "p><script", "__proto__", "constructor"])
      expect(render(el(tag, t("alert(1)")))).toBe("");
    // Nothing but the tag name comes from the node: stray attributes are ignored.
    expect(render({ tag: "p", href: "javascript:alert(1)", alt: '"><script>', children: [t("y")] })).toBe("<p>y</p>");
  });

  test("turns h1 into h2 and removes blank blocks, but keeps table cells", () => {
    expect(render(el("h1", t("h")))).toBe("<h2>h</h2>");
    expect(render(el("p", t("\u00a0 \n")), el("p", el("strong")), el("ul", el("li")), { tag: "p" })).toBe("");
    expect(render(el("tr", el("td")), { tag: "br" })).toBe("<tr><td></td></tr><br>");
  });

  test("stops at the depth and node limits", () => {
    let deep = t("leaf");
    for (let i = 0; i < 80; i++) deep = el("strong", deep);
    expect(render(deep)).toContain("leaf");
    expect(render(el("strong", deep))).not.toContain("leaf");
    const many = Array.from({ length: 40_005 }, () => ({ tag: "br" }));
    expect(render(...many)).toBe("<br>".repeat(40_000));
  });
});

describe("links", () => {
  test("resolves internal links through the release", () => {
    for (const href of ["/info/", "/old/", "https://www.gascompsuperlock.com/info?x=1"])
      expect(render(a(href))).toBe('<a href="/info/">x</a>');
    expect(render(a("https://gascompsuperlock.com/missing/"))).toBe("<span>x</span>");
  });

  test("normalizes trusted external links", () => {
    for (const [href, out] of [
      ["https://wa.me", "https://wa.me/"],
      ["//wa.me/1", "https://wa.me/1"],
      ["HTTPS://WA.ME:443/1", "https://wa.me/1"],
      ["https://youtu.be/a/../b^{}?q='<>&r=é", "https://youtu.be/b%5E%7B%7D?q=%27%3C%3E&amp;r=%C3%A9"],
      ["https://wa.me/1?#", "https://wa.me/1?#"],
      ['https://wa.me/#"><`é', "https://wa.me/#%22%3E%3C%60é"],
    ] as const) expect(render(a(href))).toBe(external(out));
  });

  test("keeps every unsafe link as text", () => {
    for (const href of [
      "javascript:alert(1)", "data:text/html,x", "vbscript:x", "http://wa.me/1", "ftp://wa.me/1",
      "https://evil.example/", "https://wa.me.evil.example/", "https://evil.example\u002f@wa.me",
      "https://user@wa.me/x", "https://wa.me@evil.example/", "https://wa.me:8080/x", "https://wa.me:/x",
      "https://wa.me./x", "https://%77a.me/x", "https://faceboo\u212a.com/x", "https:/wa.me/x", "https:wa.me",
      "https://wa.me/a b", "https://wa.me/a\tb", "https://wa.me\\@evil.example", "/relative/", "",
      `https://wa.me/${"a".repeat(2048)}`,
    ]) expect(render(a(href))).toBe("<span>x</span>");
    expect(render({ tag: "a", children: [t("<b>")] })).toBe("<span>&lt;b&gt;</span>");
  });
});

describe("images", () => {
  const img = (src: string, alt?: string) => render({ tag: "img", src, alt });
  const tag = (alt: string) =>
    `<img src="${LOCAL}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;

  test("shows only mapped local media", () => {
    for (const src of [
      `${UPLOADS}/a.png`, `${UPLOADS}/a.png?v=1#f`, "/wp-content/uploads/a.png", "wp-content/uploads/a.png",
      "//www.gascompsuperlock.com/wp-content/uploads/a.png", "http://GASCOMPSUPERLOCK.com/wp-content/uploads/x/../a.png",
    ]) expect(img(src)).toBe(tag(""));
    expect(img(`${UPLOADS}/a.png`, '"><script>')).toBe(tag("&quot;&gt;&lt;script&gt;"));
  });

  test("drops other sources", () => {
    for (const src of [
      "https://evil.example/wp-content/uploads/a.png", "https://gascompsuperlock.com:8443/wp-content/uploads/a.png",
      "https://x@gascompsuperlock.com/wp-content/uploads/a.png", "data:image/png;base64,AAAA", "javascript:alert(1)",
      `${UPLOADS}/a.svg`, `${UPLOADS}/../../a.png`, `${UPLOADS}/bad.png`, `${UPLOADS}/unmapped.png`,
      `${UPLOADS}/a.png\n`,
    ]) expect(img(src)).toBe("");
    expect(render({ tag: "img" })).toBe("");
  });
});
