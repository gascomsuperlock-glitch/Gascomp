import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";

const state = { cookie: undefined, writes: 0 };
globalThis.offlineSessionTest = state;
const mock = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
const file = (path) => ({ url: new URL(path, import.meta.url).href, shortCircuit: true });
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "next/headers") return mock("export const cookies = async () => ({ get: () => ({ value: globalThis.offlineSessionTest.cookie }), set: (_name, value) => { globalThis.offlineSessionTest.writes++; globalThis.offlineSessionTest.cookie = value; } });");
  if (specifier === "@/shared/lib/data-service") return file("../../../shared/lib/data-service.ts");
  if (specifier === "@/shared/lib/ticket-links") return file("../../../shared/lib/ticket-links.ts");
  if (specifier === "@/shared/lib/session-cookie") return mock("export const getSessionCookieSecurity = async () => true;");
  if (specifier === "@/features/auth/server/session") return file("./session.ts");
  return next(specifier, context);
} });
const { createSessionToken, getAdminSession } = await import("./session.ts");
const { loginAction } = await import("./actions.ts");
hooks.deregister();

const settings = { GASCOMP_ADMIN_USERNAME: "test-admin", GASCOMP_ADMIN_PASSWORD: "test-password-123", GASCOMP_AUTH_SECRET: "test-secret-".repeat(4) };
const keys = [...Object.keys(settings), "GASCOMP_DATA_SERVICE"];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
beforeEach(() => {
  Object.assign(process.env, settings);
  delete process.env.GASCOMP_DATA_SERVICE;
  Object.assign(state, { cookie: undefined, writes: 0 });
});
after(() => {
  delete globalThis.offlineSessionTest;
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
const credentials = () => {
  const form = new FormData();
  form.set("username", settings.GASCOMP_ADMIN_USERNAME);
  form.set("password", settings.GASCOMP_ADMIN_PASSWORD);
  return form;
};

test("a valid admin cookie gives no session while the database is offline", async () => {
  state.cookie = createSessionToken(settings.GASCOMP_ADMIN_USERNAME);
  assert.equal(await getAdminSession(), null);
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  assert.equal((await getAdminSession())?.username, settings.GASCOMP_ADMIN_USERNAME);
});

test("correct credentials create a session only while the database is online", async () => {
  assert.match((await loginAction({}, credentials())).error, /paused/);
  assert.equal(state.writes, 0);
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  assert.ok((await loginAction({}, credentials())).redirectTo);
  assert.equal(state.writes, 1);
});

test("on MySQL a session exists only for callers that name a moved feature", async () => {
  state.cookie = createSessionToken(settings.GASCOMP_ADMIN_USERNAME);
  process.env.GASCOMP_DATA_SERVICE = "mysql";
  assert.equal(await getAdminSession(), null);
  for (const feature of ["admin", "warranty", "care-direct"]) assert.equal((await getAdminSession(feature))?.username, settings.GASCOMP_ADMIN_USERNAME, feature);
  state.cookie = "forged.token";
  assert.equal(await getAdminSession("warranty"), null);
  assert.ok((await loginAction({}, credentials())).redirectTo);
});
