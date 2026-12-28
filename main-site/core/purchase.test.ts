import { describe, expect, test } from "bun:test";
import { purchaseUrl } from "./purchase";

test("keeps verified store URLs and decodes the entities WooCommerce leaves in them", () => {
  expect(purchaseUrl("https://shopee.co.id/Gascomp-i.780929103.28525083410?a=1&#038;b=2"))
    .toBe("https://shopee.co.id/Gascomp-i.780929103.28525083410?a=1&b=2");
  expect(purchaseUrl("https://s.shopee.co.id/AbC123?x=1&amp;y=2")).toBe("https://s.shopee.co.id/AbC123?x=1&y=2");
  expect(purchaseUrl("https://shopee.co.id/product/780929103/123/")).toBe("https://shopee.co.id/product/780929103/123/");
  expect(purchaseUrl("HTTPS://S.Shopee.co.id:443/abc")).toBe("https://s.shopee.co.id/abc");
  expect(purchaseUrl("https://s.shopee.co.id/abc?q=é'\"")).toBe("https://s.shopee.co.id/abc?q=%C3%A9%27%22");
});

test("rejects other stores, markup and unsafe URLs", () => {
  for (const value of [
    undefined, null, 5, "",
    "javascript:alert(1)", "http://s.shopee.co.id/abc",
    "https://shopee.co.id.evil.test/x-i.780929103.1", "https://shopee.co.id/x-i.999.1",
    "https://shopee.co.id/redirect?url=https://evil.test", "https://user@shopee.co.id/x-i.780929103.1",
    "https://s.shopee.co.id:8443/abc", "https://s.shopee.co.id/abc&#10;", "<a>https://s.shopee.co.id/abc</a>",
    "https://s.shopee.co.id/abc\\def", "https://s.shopee.co.id/abc#fragment", " https://s.shopee.co.id/abc",
    "https://s.shopee.co.id/a/b", "https://s.shopee.co.id/", `https://s.shopee.co.id/${"a".repeat(2100)}`,
  ])
    expect([value, purchaseUrl(value)]).toEqual([value, null]);
});

// Open differences: the generic URL parser and HTML decoder accept more than the store rule intends.
describe("strict store URL syntax", () => {

  test("the host must be spelled out", () => {
    for (const url of ["https:/s.shopee.co.id/a", "https:s.shopee.co.id/a", "https:////s.shopee.co.id/a", "https://:@s.shopee.co.id/a",
      "https://@s.shopee.co.id/a", "https://s.shopee.co.id:0443/a", "https://s%2Eshopee.co.id/a", "https://\uff53.shopee.co.id/a"])
      expect(purchaseUrl(url), url).toBeNull();
    expect(purchaseUrl("https://s.shopee.co.id:443/a")).toBe("https://s.shopee.co.id/a");
  });
});
