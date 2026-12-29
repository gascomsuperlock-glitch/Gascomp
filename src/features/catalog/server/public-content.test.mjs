import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const state = { clients: 0 };
globalThis.publicContentTest = state;
const mock = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "server-only") return mock("export {};");
  // Every query fails, as it does when the Supabase project no longer exists.
  if (specifier === "@supabase/supabase-js") return mock(`export const createClient = () => {
    globalThis.publicContentTest.clients++;
    const query = new Proxy({}, { get: (_, key) => key === "then"
      ? (done) => done({ data: null, error: new Error("Project not found") })
      : () => query });
    return { from: () => query };
  };`);
  if (specifier.endsWith("/model/default-content")) return mock('export const DEFAULT_CONTENT = { products: [], whatsappNumber: "", supportHours: "" };');
  if (specifier.endsWith(".json")) return { url: pathToFileURL(resolve("src", specifier.slice(2))).href, format: "json", shortCircuit: true };
  if (specifier.startsWith("@/")) return { url: pathToFileURL(resolve("src", specifier.slice(2) + ".ts")).href, shortCircuit: true };
  if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) return next(specifier + ".ts", context);
  return next(specifier, context);
} });
const { loadPublicSiteContent } = await import("./content-store.ts");
hooks.deregister();

const snapshot = JSON.parse(await readFile(new URL("../data/catalog-snapshot.json", import.meta.url), "utf8"));
const keys = ["GASCOMP_DATA_SERVICE", "SUPABASE_URL", "SUPABASE_SECRET_KEY"];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
beforeEach(() => {
  state.clients = 0;
  delete process.env.GASCOMP_DATA_SERVICE;
  process.env.SUPABASE_URL = "https://database.example.test";
  process.env.SUPABASE_SECRET_KEY = "test-secret-key";
});
after(() => {
  delete globalThis.publicContentTest;
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("offline public content is the bundled snapshot with no Supabase client", async () => {
  assert.deepEqual(await loadPublicSiteContent(), { content: snapshot, storageMode: "static" });
  assert.equal(state.clients, 0);
});

test("a Supabase failure falls back to the bundled snapshot", async (t) => {
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  t.mock.method(console, "error", () => {});
  const loaded = await loadPublicSiteContent();
  assert.ok(state.clients > 0);
  assert.deepEqual(loaded.content, snapshot);
  assert.equal(loaded.storageMode, "static");
  assert.match(loaded.error, /Supabase is unavailable/);
});

test("online without Supabase configuration keeps the local default content", async () => {
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    assert.equal((await loadPublicSiteContent()).storageMode, "local");
  } finally {
    if (publicUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = publicUrl;
  }
});
