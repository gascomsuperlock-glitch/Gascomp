import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportPublic } from "./export";

const root = mkdtempSync(join(tmpdir(), "gs-export-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let next = 0;
const directory = () => join(root, String(next++));

const json = (data: unknown, pages = "1") =>
  new Response(JSON.stringify(data), { headers: { "content-type": "application/json", "x-wp-totalpages": pages } });

function source(answer: (url: URL) => Response) {
  const urls: string[] = [];
  const waits: number[] = [];
  return {
    urls,
    waits,
    run: (dir: string, write = false) =>
      exportPublic(dir, write, async (url) => {
        urls.push(url);
        return answer(new URL(url));
      }, (ms) => void waits.push(ms)),
  };
}

const item = (kind: string, extra: object = {}) => ({
  id: 1, slug: `sample-${kind}`, link: `/sample-${kind}/`, permalink: `/sample-${kind}/`,
  title: { rendered: "Sample title" }, content: { rendered: "<p>Sample body</p>" },
  name: "Sample item", description: "<p>Sample item body</p>", ...extra,
});

const site = (guide: boolean, postExtra: object = {}) => (url: URL) => {
  expect(url.origin).toBe("https://gascompsuperlock.com");
  const last = url.pathname.split("/").at(-1);
  if (last === "types") return json(guide ? { custom: { slug: "panduan", rest_base: "sample-guides" } } : {});
  if (last === "categories") return json([{ id: 4, name: "Sample topic", link: "/category/sample/" }]);
  if (last === "products")
    return json([item("product", {
      is_purchasable: true, type: "external", add_to_cart: { url: "https://s.shopee.co.id/synthetic" },
    })]);
  if (last === "posts")
    return json([item("post", {
      categories: [4, 99],
      content: { rendered: '<img src="https://tracker.test/pixel.png"><form><input name="s" required></form>' },
      _embedded: { "wp:featuredmedia": [{ source_url: "/wp-content/uploads/sample.jpg" }] },
      ...postExtra,
    })]);
  if (last === "pages") return json([item("page")]);
  return json([item("guide")]);
};

test("a dry run notes an absent guide type, paces every request and writes nothing", async () => {
  const mock = source(site(false));
  const dir = directory();
  expect(await mock.run(dir)).toEqual({
    guideSource: "absent", imageRejections: { "image-host:https://tracker.test": 1 },
    postsWithImages: 1, productsWithPurchaseUrl: 1, purchasableProducts: 1,
    counts: { page: 1, post: 1, product: 1, guide: 0 }, forms: 1, approved: false, written: false,
  });
  expect(mock.waits).toEqual(mock.urls.slice(1).map(() => 2000));
  expect(() => readdirSync(dir)).toThrow();
});

test("a discovered guide type is exported into a v2 snapshot", async () => {
  const mock = source(site(true));
  const dir = directory();
  expect(await mock.run(dir, true)).toMatchObject({ guideSource: "/wp-json/wp/v2/sample-guides", counts: { guide: 1 } });
  const base = "https://gascompsuperlock.com/wp-json";
  expect(mock.urls.slice(0, 3)).toEqual([
    `${base}/wp/v2/categories?_fields=id%2Cname%2Cslug%2Clink%2Ccount&per_page=100&page=1`,
    `${base}/wp/v2/types`,
    `${base}/wp/v2/pages?_embed=wp%3Afeaturedmedia&_fields=id%2Clink%2Cslug%2Ctitle%2Ccontent%2Cexcerpt%2Cdate_gmt%2Cmodified_gmt%2C_links%2C_embedded&per_page=100&page=1`,
  ]);
  expect(mock.urls[4]).toBe(`${base}/wc/store/v1/products?catalog_visibility=visible&per_page=100&page=1`);
  const snapshot = JSON.parse(readFileSync(join(dir, "snapshot.json"), "utf8"));
  expect(snapshot).toMatchObject({ version: 2, approved: false });
  expect(snapshot.records).toHaveLength(4);
  expect(snapshot.records[1].categories).toEqual([{ id: 4, name: "Sample topic", path: "/category/sample/" }]);
  expect(readdirSync(dir)).toEqual(["snapshot.json"]);
});

test("duplicate permalinks, bad types and bad responses fail closed", async () => {
  await expect(source(site(false, { link: "/sample-page/" })).run(directory())).rejects.toThrow("Duplicate");
  for (const types of [[], null, { panduan: {} }, { panduan: { rest_base: "../users" } },
    { panduan: { rest_base: "https://evil.test" } }])
    await expect(source((url) => json(url.pathname.endsWith("types") ? types : [])).run(directory())).rejects.toThrow();
  const answers = [
    () => new Response("[]", { headers: { "content-type": "application/json" } }),
    () => json([], "21"),
    () => json({}),
    () => new Response("error", { status: 500 }),
    () => new Response("[]", { headers: { "content-type": "text/html", "x-wp-totalpages": "1" } }),
    () => new Response("x".repeat(12_000_001), { headers: { "content-type": "application/json", "x-wp-totalpages": "1" } }),
  ];
  for (const answer of answers) await expect(source(answer).run(directory())).rejects.toThrow();
});

test("collections follow pagination", async () => {
  const mock = source((url) => {
    const page = Number(url.searchParams.get("page"));
    if (url.pathname.endsWith("categories"))
      return json([{ id: page, name: `Topic ${page}`, link: `/category/t${page}/` }], "2");
    return json(url.pathname.endsWith("types") ? {} : []);
  });
  await mock.run(directory());
  expect(mock.urls.filter((url) => url.includes("/categories"))).toHaveLength(2);
});
