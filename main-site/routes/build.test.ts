import { describe, expect, test } from "bun:test";
import { buildManifest } from "./build";
import { type Rule, validateManifest } from "./manifest";
import { sampleInputs } from "./test-sample";

const inSection = (rules: Rule[], section: Rule["section"]) => rules.filter((rule) => rule.section === section);

describe("buildManifest", () => {
  test("is deterministic, valid and keeps the section order", () => {
    const manifest = buildManifest(sampleInputs());
    expect(JSON.stringify(manifest)).toBe(JSON.stringify(buildManifest(sampleInputs())));
    expect(validateManifest(manifest)).toEqual([]);
    expect([...new Set(manifest.rules.map((rule) => rule.section))]).toEqual([
      "HostRedirects", "Gone", "Blocked", "TrailingSlash", "StaticRedirects", "ReleaseRedirects", "LegacyUploads",
      "LegacyId", "Search", "Pagination", "Retired",
    ]);
    expect(Object.keys(manifest)).toEqual(["apex_host", "headers", "path_headers", "mime_types", "error_pages", "rules"]);
    for (const rule of manifest.rules)
      expect(Object.keys(rule)).toEqual([
        "section", "host", "pattern", "ignore_case", "unless", "direct", "query", "requires_file", "action",
      ]);
  });

  test("orders ids numerically and release data by UTF-8 bytes", () => {
    const rules = buildManifest(sampleInputs({
      ids: new Map([[100, "/b/"], [9, "/a$1/"]]),
      redirects: new Map([["/\u{1F600}/", "/x/"], ["/\uFF01/", "/100%25/"]]),
      retired: ["/b.c/", "/a/", "/a/", "no-slash", "/blog/"],
    })).rules;
    expect(inSection(rules, "LegacyId").map((rule) => [rule.query, rule.action])).toEqual([
      [{ LegacyId: { id: 9 } }, { Redirect: { status: 308, target: "/a\\$1/", query: "Drop" } }],
      [{ LegacyId: { id: 100 } }, { Redirect: { status: 308, target: "/b/", query: "Drop" } }],
      ["AnyLegacyId", "NotFound"],
    ]);
    expect(inSection(rules, "ReleaseRedirects").map((rule) => rule.pattern)).toEqual(["^/\uFF01/$", "^/\u{1F600}/$"]);
    expect(inSection(rules, "ReleaseRedirects")[0]!.action).toEqual(
      { Redirect: { status: 308, target: "/100\\%25/", query: "Drop" } });
    // Sorted, unique, rooted, and without the page that still exists.
    expect(inSection(rules, "Retired").map((rule) => rule.pattern)).toEqual(["^/a/$", "^/b\\.c/$"]);
  });

  test("builds listing rules only for listings that need them", () => {
    const rules = buildManifest(sampleInputs({
      paginated: new Map([["/z/", 4], ["/a/", 2], ["/one/", 1], ["relative", 9]]),
      searchable: [],
    })).rules;
    expect(inSection(rules, "Search")).toEqual([]);
    expect(inSection(rules, "Pagination").map((rule) => [rule.pattern, rule.requires_file])).toEqual([
      ["^/(a/|z/)$", "_p/%1/$1index.html"],
      ["^/(a/)$", "_p/2/$1index.html"],
      ["^/(z/)$", "_p/4/$1index.html"],
      ["^/(a/|z/)$", null],
    ]);
    expect(inSection(buildManifest(sampleInputs({ paginated: new Map() })).rules, "Pagination")).toEqual([]);
  });
});
