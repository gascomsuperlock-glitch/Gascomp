import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";

const state = { clients: 0 };
globalThis.dataServiceTest = state;
const mock = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "server-only") return mock("export {};");
  if (specifier === "@supabase/supabase-js") return mock("export const createClient = () => { globalThis.dataServiceTest.clients++; return {}; };");
  if (specifier === "@/shared/lib/data-service") return { url: new URL("./data-service.ts", import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
} });
const { isDataServiceOnline, isMysqlService, whenDataServiceOnline } = await import("./data-service.ts");
const supabase = await import("../integrations/supabase/server.ts");
hooks.deregister();

const keys = ["GASCOMP_DATA_SERVICE", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_PUBLISHABLE_KEY"];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
beforeEach(() => {
  state.clients = 0;
  delete process.env.GASCOMP_DATA_SERVICE;
  process.env.SUPABASE_URL = "https://database.example.test";
  process.env.SUPABASE_SECRET_KEY = "test-secret-key";
  process.env.SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
});
after(() => {
  delete globalThis.dataServiceTest;
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("the data service is online only for the exact supabase value", () => {
  assert.equal(isDataServiceOnline(), false);
  for (const value of ["", "true", "SUPABASE", "supabase-old", "off"]) {
    process.env.GASCOMP_DATA_SERVICE = value;
    assert.equal(isDataServiceOnline(), false, value);
  }
  for (const value of ["supabase", " supabase \n"]) {
    process.env.GASCOMP_DATA_SERVICE = value;
    assert.equal(isDataServiceOnline(), true, value);
  }
});

test("offline route handlers answer 503 without calling the handler or reading the body", async () => {
  let calls = 0;
  const route = whenDataServiceOnline(async () => { calls++; return new Response("handled"); });
  const request = new Request("https://example.test/claims", { method: "POST", body: "private claim" });
  const response = await route(request);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(Number(response.headers.get("retry-after")) > 0);
  assert.deepEqual(await response.json(), { error: "This service is temporarily unavailable. Please contact us on WhatsApp." });
  assert.equal(calls, 0);
  assert.equal(request.bodyUsed, false);
});

test("online route handlers receive every argument and return their own result", async () => {
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  const request = new Request("https://example.test/reports/1");
  const context = { params: Promise.resolve({ reportId: "1" }) };
  const expected = new Response("handled", { status: 201 });
  const route = whenDataServiceOnline((...args) => {
    assert.deepEqual(args, [request, context]);
    return expected;
  });
  assert.equal(await route(request, context), expected);
});

test("no Supabase client is created offline even when the URL and keys are set", () => {
  assert.equal(supabase.isSupabaseConfigured(), false);
  assert.equal(supabase.createAdminSupabaseClient(), null);
  assert.equal(supabase.createPublicSupabaseClient(), null);
  assert.equal(state.clients, 0);
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  assert.equal(supabase.isSupabaseConfigured(), true);
  assert.ok(supabase.createAdminSupabaseClient());
  assert.ok(supabase.createPublicSupabaseClient());
  assert.equal(state.clients, 2);
});

test("MySQL serves only the features that moved to it", async () => {
  process.env.GASCOMP_DATA_SERVICE = "mysql";
  assert.equal(isMysqlService(), true);
  assert.equal(isDataServiceOnline(), false);
  for (const feature of ["admin", "warranty", "care-direct"]) assert.equal(isDataServiceOnline(feature), true, feature);
  const handler = () => new Response("handled");
  assert.equal((await whenDataServiceOnline(handler)()).status, 503);
  assert.equal((await whenDataServiceOnline(handler, "warranty")()).status, 200);
  assert.equal(supabase.isSupabaseConfigured(), false);
  assert.equal(supabase.createAdminSupabaseClient(), null);
  delete process.env.GASCOMP_DATA_SERVICE;
  assert.equal(isDataServiceOnline("warranty"), false);
});
