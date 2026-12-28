import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isLocalMedia, legacyUploadRules, resolveLegacyUpload } from "./media";

const PREFIX = "/wp-content/uploads/2026/01/";
const target = (n: number) => `/main-media/${n.toString(16).repeat(64)}.webp`;
const source = (name: string, host = "gascompsuperlock.com") => `https://${host}${PREFIX}${name}`;
const fixture = { [source("photo.jpg")]: target(1), [source("item-a1b2@resize_w450_nl.webp")]: target(1) };
const resolveName = (name: string, media: Record<string, string> = fixture) =>
  resolveLegacyUpload(PREFIX + name, media);

test("local media file names", () => {
  expect(isLocalMedia(target(1))).toBe(true);
  for (const bad of [
    "../release.json", "..%2f", "", "/main-media/.webp", target(1).replace("webp", "png"), `${target(1)}/../x`,
    target(10).toUpperCase(), `/main-media/${"a".repeat(63)}.webp`, `/main-media/${"g".repeat(64)}.webp`,
  ]) expect([bad, isLocalMedia(bad)]).toEqual([bad, false]);
});

test("exact match and two-step size fallback", () => {
  for (const name of [
    "photo.jpg", "photo-300x200.jpg", "photo-1024x768.jpg", "photo-scaled.jpg", "photo-scaled-300x200.jpg",
    "photo-1x99999-scaled.jpg", "photo-0x0.jpg",
  ]) expect([name, resolveName(name)]).toEqual([name, target(1)]);
  for (const name of [
    "other.jpg", "other-300x200.jpg", "photo-scaled-scaled-scaled.jpg", "photo-100000x1.jpg", "photo-1X1.jpg",
    "photo-Scaled.jpg", "photo-١x١.jpg",
  ]) expect([name, resolveName(name)]).toEqual([name, null]);
});

test("traversal and wrong prefixes are rejected", () => {
  for (const path of [
    "/wp-content/uploads/../release.json", "/wp-content/uploads/2026/../01/photo.jpg", "/wp-content/uploads/a%2fb",
    "/wp-content/uploads/a%5Cb", "/wp-content/uploads/%00", "/wp-content/uploads/",
    "/wp-content/uploads//photo.jpg", "/wp-content/uploads/%2e/photo.jpg", "/wp-content/uploads/%2E%2E/photo.jpg",
    "/wp-content/uploads/%FF", "/wp-content/uploads/%", "/other/photo.jpg", source("photo.jpg"),
  ]) expect([path, resolveLegacyUpload(path, fixture)]).toEqual([path, null]);
});

test("percent decoding and sub-delimiters", () => {
  for (const name of [
    "item-a1b2@resize_w450_nl.webp", "item-a1b2%40resize_w450_nl.webp", "item-a1b2@resize_w450_nl-300x300.webp",
    "item-a1b2%40resize_w450_nl-300x300.webp", "%70hoto%2Ejpg",
  ]) expect([name, resolveName(name)]).toEqual([name, target(1)]);
  const media = {
    [source("a@,+&=:$;.jpg")]: target(1),
    [source("caf%C3%A9%20photo.jpg")]: target(2),
    [source("100%25.jpg")]: target(3),
  };
  expect(resolveName("a%40%2c%2b%26%3d%3a%24%3b.jpg", media)).toBe(target(1));
  expect(resolveName("caf%c3%a9%20photo.jpg", media)).toBe(target(2));
  expect(resolveName("café photo.jpg", media)).toBe(target(2));
  expect(resolveName("100%25.jpg", media)).toBe(target(3));
  expect(legacyUploadRules(media)).toHaveLength(3);
});

test("source hosts are not filtered, but a source must be an absolute URL", () => {
  for (const host of ["gascompsuperlock.com", "www.gascompsuperlock.com", "cdn.example.org"])
    expect(resolveName("photo.jpg", { [source("photo.jpg", host)]: target(1) })).toBe(target(1));
  expect(resolveName("photo.jpg", { [`${PREFIX}photo.jpg`]: target(1) })).toBeNull();
});

/** The rules of `path` must match exactly when the resolver finds a target, and only that one. */
function compiled(media: Record<string, string>) {
  const rules = legacyUploadRules(media).map((rule) => ({ regex: new RegExp(rule.pattern, "u"), target: rule.target }));
  return (path: string) => rules.filter((rule) => rule.regex.test(path)).map((rule) => rule.target);
}

test("rules agree with the resolver, including collisions and regex metacharacters", () => {
  const names = [
    "photo.jpg", "photo-300x200.jpg", "photo-scaled-scaled.jpg", "a+b(1)%5B2%5D$.webp", "a@,b.jpg",
    "caf%C3%A9%20photo.jpg", "no-extension", "100%25.jpg",
  ];
  const media = Object.fromEntries(names.map((name, i) => [source(name), target(i)]));
  expect(legacyUploadRules(media)).toHaveLength(names.length);
  expect(legacyUploadRules(media)).toEqual(legacyUploadRules(media));
  const matches = compiled(media);
  for (const name of names) {
    const dot = name.lastIndexOf(".");
    const [stem, extension] = dot < 0 ? [name, ""] : [name.slice(0, dot), name.slice(dot)];
    for (const a of ["", "-300x200", "-scaled", "-1x2", "-99999x00001", "-100000x1"]) {
      for (const b of ["", "-300x200", "-scaled", "-1x2"]) {
        const path = PREFIX + stem + a + b + extension;
        for (const variant of [
          path,
          path.replaceAll("@", "%40").replaceAll("+", "%2b").replaceAll("-", "%2D"),
          path.replaceAll("photo", "%70hoto"),
        ]) {
          const resolved = resolveLegacyUpload(variant, media);
          expect([variant, matches(variant)]).toEqual([variant, resolved === null ? [] : [resolved]]);
        }
      }
    }
  }
});

const release = join(import.meta.dir, "../../.data/main-site/release.json");

describe.skipIf(!existsSync(release))("real release", () => {
  test("every media source has exactly one matching rule", () => {
    const media = (JSON.parse(readFileSync(release, "utf8")) as { media: Record<string, string> }).media;
    expect(legacyUploadRules(media)).toHaveLength(Object.keys(media).length);
    const matches = compiled(media);
    const wrong = Object.entries(media).filter(([url, local]) => {
      const { pathname } = new URL(url);
      const found = matches(pathname);
      return found.length !== 1 || found[0] !== local || resolveLegacyUpload(pathname, media) !== local;
    });
    // Count only: the sources are private.
    expect(wrong.length).toBe(0);
  }, 60_000);
});
