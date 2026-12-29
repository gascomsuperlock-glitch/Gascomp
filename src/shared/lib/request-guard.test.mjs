import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { isSameOrigin, isTrustedOrigin } from "./request-guard.ts";

const original = process.env.GASCOMP_PUBLIC_BASE_URL;
afterEach(() => { if (original === undefined) delete process.env.GASCOMP_PUBLIC_BASE_URL; else process.env.GASCOMP_PUBLIC_BASE_URL = original; });
// Behind the proxy the request URL is the internal address; only the headers name the public one.
const request = (origin, host) => new Request("http://127.0.0.1:3000/admin/content", { method: "POST", headers: { ...(origin && { origin }), ...(host && { host }) } });

test("a request is accepted from the address the visitor sees, on every domain of the site", () => {
  delete process.env.GASCOMP_PUBLIC_BASE_URL;
  for (const domain of ["support.example.test", "bantuan.example.test"]) for (const check of [isSameOrigin, isTrustedOrigin]) assert.equal(check(request(`https://${domain}`, domain)), true, domain);
  for (const origin of ["https://evil.test", "null", "", "https://support.example.test.evil.test", "https://support.example.test/path"]) for (const check of [isSameOrigin, isTrustedOrigin]) assert.equal(check(request(origin, "support.example.test")), false, origin);
});

test("the configured address is trusted when the proxy hides the original host", () => {
  process.env.GASCOMP_PUBLIC_BASE_URL = "https://support.example.test/";
  assert.equal(isTrustedOrigin(request("https://support.example.test", "127.0.0.1:3000")), true);
  assert.equal(isTrustedOrigin(request("https://evil.test", "127.0.0.1:3000")), false);
  assert.equal(isTrustedOrigin(request(undefined, "127.0.0.1:3000")), false);
  assert.equal(isSameOrigin(request("https://support.example.test", "127.0.0.1:3000")), false);
});
