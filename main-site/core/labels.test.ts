import { expect, test } from "bun:test";
import { pageTitle } from "./labels";

test("fixed labels in both languages, fallback otherwise", () => {
  expect(pageTitle("/kontak/", "id", "x")).toBe("Hubungi Kami");
  expect(pageTitle("/kontak/", "en", "x")).toBe("Contact Us");
  expect(pageTitle("/product/", "id")).toBe("Produk Gascomp");
  expect(pageTitle("/lain/", "id", "Judul")).toBe("Judul");
  expect(pageTitle("/lain/", "id")).toBe("Gascomp");
  expect(pageTitle("__proto__", "id", "Judul")).toBe("Judul");
});
