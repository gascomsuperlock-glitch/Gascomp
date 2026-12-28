import assert from "node:assert/strict";
import test from "node:test";
import { filterResolutionRecords, uniqueProductMatch } from "./record-filter.ts";

const record = (id, overrides = {}) => ({
  id: `RES-00000000-0000-4000-8000-00000000000${id}`, version: 1, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
  customerName: "Sample Buyer", whatsapp: "628123456789", orderNumber: "ORD-100", store: "Sample Store", productName: "Sample Lock", sku: "SKU-1",
  problem: "Missing screws", resolution: "spare_part", ...overrides,
});
const records = [
  record(1),
  record(2, { customerName: "Other Person", whatsapp: "", orderNumber: "JP123", store: "Second Shop", productName: "Door Bolt", sku: "BOLT-9", resolution: "wrong_item" }),
  record(3, { orderNumber: "ORD-300", resolution: "missing_item" }),
];

test("search matches every listed field, case-insensitively", () => {
  for (const [query, expected] of [["res-00000000-0000-4000-8000-000000000002", [2]], ["other person", [2]], ["628123", [1, 3]], ["jp123", [2]], ["door bolt", [2]], ["bolt-9", [2]], ["second shop", [2]]]) {
    assert.deepEqual(filterResolutionRecords(records, query, "all").map((item) => Number(item.id.slice(-1))), expected, query);
  }
  assert.equal(filterResolutionRecords(records, "  ", "all").length, 3);
  assert.equal(filterResolutionRecords(records, "nothing-here", "all").length, 0);
});

test("type filter combines with search", () => {
  assert.deepEqual(filterResolutionRecords(records, "", "missing_item").map((item) => item.orderNumber), ["ORD-300"]);
  assert.equal(filterResolutionRecords(records, "ORD", "wrong_item").length, 0);
  assert.equal(filterResolutionRecords(records, "ORD", "spare_part").length, 1);
});

test("uniqueProductMatch requires exactly one match", () => {
  const products = [{ id: "a", name: "Lock A", sku: "SKU-A" }, { id: "b", name: "Lock B", sku: "" }, { id: "c", name: "Lock B", sku: "" }, { id: "d", name: "Lock D", sku: "SKU-A" }];
  assert.equal(uniqueProductMatch(products, "name", " lock a ")?.id, "a");
  assert.equal(uniqueProductMatch(products, "name", "Lock B"), null);
  assert.equal(uniqueProductMatch(products, "sku", "SKU-A"), null);
  assert.equal(uniqueProductMatch(products, "sku", ""), null);
  assert.equal(uniqueProductMatch(products, "name", "Missing"), null);
});
