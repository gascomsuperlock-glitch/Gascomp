import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, resetDatabase } from "../../../shared/integrations/mysql/test-database.mjs";

const { deleteServiceCenter, loadPublicServiceCenters, loadServiceCenters, saveServiceCenter } = await import("./store.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const input = (change = {}) => ({ name: "Synthetic Center", provinceCode: "31", city: "Jakarta", address: "Jl. Uji “1” 🔧", phone: "021-555000", whatsapp: "", hours: "09.00-17.00", mapsUrl: "", latitude: -6.2, longitude: 106.816666, active: true, ...change });

test("a location is added, changed and deleted with every field intact", async () => {
  const { center } = await saveServiceCenter(input());
  assert.deepEqual(center, { ...input(), id: center.id });
  assert.deepEqual((await loadServiceCenters()).centers, [center]);
  const changed = { ...center, name: "Renamed Center", mapsUrl: "https://maps.app.goo.gl/synthetic", latitude: -7.25, active: false };
  assert.deepEqual((await saveServiceCenter({ ...changed, id: center.id.toUpperCase() })).center, changed);
  assert.deepEqual((await loadServiceCenters()).centers, [changed]);
  assert.deepEqual(await deleteServiceCenter(center.id), { deletedId: center.id });
  assert.deepEqual((await loadServiceCenters()).centers, []);
  assert.deepEqual(await deleteServiceCenter(center.id), { deletedId: center.id });
  assert.match((await saveServiceCenter(changed)).error, /no longer exists/);
});

test("customers see active locations only, in name order", async () => {
  for (const change of [{ name: "Zeta" }, { name: "alpha" }, { name: "Hidden", active: false }]) await saveServiceCenter(input(change));
  assert.deepEqual((await loadPublicServiceCenters()).centers.map(({ name }) => name), ["alpha", "Zeta"]);
  assert.equal((await loadServiceCenters()).centers.length, 3);
});

test("a database failure is reported without internal details", async () => {
  faults.sql = (sql) => /service_centers/.test(sql);
  assert.deepEqual(await loadPublicServiceCenters(), { centers: [], error: "Service centers are unavailable. Please try again later." });
  assert.match((await saveServiceCenter(input())).error, /could not be saved/);
  assert.match((await deleteServiceCenter("12345678-abcd-1234-abcd-123456789abc")).error, /could not be deleted/);
});
