import { describe, expect, test } from "bun:test";
import { checkBase } from "./host";

describe("checkBase", () => {
  test("allows local hosts", () => {
    expect(checkBase("http://127.0.0.1:3200", null)).toBe("http://127.0.0.1:3200");
    expect(checkBase("http://localhost:3000/path", null)).toBe("http://localhost:3000");
  });

  test("other hosts need an exact allow-host", () => {
    const base = "https://uji.gascompsuperlock.com";
    for (const allow of [null, "gascompsuperlock.com", "*.gascompsuperlock.com", "other.example.test"])
      expect(() => checkBase(base, allow)).toThrow("non-local");
    expect(checkBase(base, "UJI.GASCOMPSUPERLOCK.COM.")).toBe(base);
    expect(checkBase(`${base}.`, "uji.gascompsuperlock.com")).toBe(`${base}.`);
    expect(() => checkBase("http://[::1]:3200", null)).toThrow("non-local");
  });

  test("refuses production hosts even when allowed, in any spelling", () => {
    for (const host of [
      "gascompsuperlock.com", "www.gascompsuperlock.com", "support.gascompsuperlock.com",
      "bantuan.gascompsuperlock.com", "gc-technology.gascompsuperlock.com",
      "zengxin-technology.gascompsuperlock.com", "gascompsuperlock.com.", "GASCOMPSUPERLOCK.COM.",
      "%67ascompsuperlock.com",
    ]) {
      expect(() => checkBase(`https://${host}/`, host)).toThrow("Refusing to send");
      expect(() => checkBase(`https://${host}/`, null)).toThrow("Refusing to send");
    }
  });

  test("rejects invalid and non-HTTP bases", () => {
    expect(() => checkBase("not a url", null)).toThrow("Invalid");
    expect(() => checkBase("ftp://127.0.0.1", null)).toThrow("http");
  });
});
