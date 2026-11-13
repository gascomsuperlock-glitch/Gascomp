import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) return next(specifier + ".ts", context);
  return next(specifier, context);
} });
const { RESOLUTION_CSV_HEADERS, dateRangeBounds, jakartaDate, resolutionExportFileName, availableRecordDates, resolutionCsv } = await import("./record-export.ts");
const warranty = await import("../../warranty/model/ticket-export.ts");
hooks.deregister();

const record = {
  id: "RES-00000000-0000-4000-8000-000000000001", version: 1,
  createdAt: "2026-10-31T17:00:00.000Z", updatedAt: "2026-11-02T18:23:45.000Z",
  customerName: "Sample Customer", whatsapp: "6281234567890", orderNumber: "000123456789",
  problem: "Missing part", productName: "Sample product", resolution: "spare_part", sku: "SAMPLE-1", store: "Sample store",
};

test("CSV has the exact ordered headers, BOM, CRLF and header-only empty output", () => {
  const headers = ["Date", "Name", "Phone", "Order / Tracking number", "Issue", "Product", "Resolution", "Record ID", "SKU", "Store", "Created at (Jakarta)", "Updated at (Jakarta)"];
  assert.deepEqual(RESOLUTION_CSV_HEADERS, headers);
  assert.equal(resolutionCsv([]), "\uFEFF" + headers.map(value => `"${value}"`).join(",") + "\r\n");
  const csv = resolutionCsv([record]);
  assert.equal(csv.split("\r\n").length, 3);
  assert.equal(csv.replaceAll("\r\n", "").includes("\n"), false);
});

test("CSV exports every field in order and timestamps in Jakarta, crossing midnight at 17:00Z", () => {
  assert.equal(resolutionCsv([record]).split("\r\n")[1],
    '"01/11/2026","Sample Customer","6281234567890","000123456789","Missing part","Sample product","Kirim sparepart","RES-00000000-0000-4000-8000-000000000001","SAMPLE-1","Sample store","01/11/2026, 00:00:00","03/11/2026, 01:23:45"');
  assert.ok(resolutionCsv([{ ...record, createdAt: "2026-10-31T16:59:59.999Z" }]).includes('"31/10/2026"'));
});

test("CSV preserves commas, quotes, newlines and optional empty values", () => {
  const csv = resolutionCsv([{ ...record, customerName: 'Sample "Name", Jr.', whatsapp: "", sku: "", problem: 'First line\n"Second line"\r\nThird line' }]);
  assert.ok(csv.includes('"Sample ""Name"", Jr.",""'));
  assert.ok(csv.includes('"First line\n""Second line""\r\nThird line"'));
  assert.ok(csv.includes('"","Sample store"'));
});

test("CSV neutralizes all formula prefixes, including leading whitespace and controls", () => {
  for (const prefix of ["=", "+", "@", "-"]) {
    for (const leading of ["", " \t", "\u0000\u001f", "\r\n"]) {
      const value = `${leading}${prefix}SUM(1,2)`;
      assert.ok(resolutionCsv([{ ...record, customerName: value }]).includes(`"'${value}"`));
    }
  }
  assert.ok(resolutionCsv([{ ...record, customerName: "Name = safe" }]).includes('"Name = safe"'));
});

test("CSV uses the three exact owner-requested labels", () => {
  for (const [resolution, label] of [["spare_part", "Kirim sparepart"], ["missing_item", "Kirim Barang Kurang"], ["wrong_item", "Kirim Barang Salah"]]) {
    assert.ok(resolutionCsv([{ ...record, resolution }]).includes(`"${label}"`));
  }
});

test("export filenames use the Resolution prefix and both dates", () => {
  assert.equal(resolutionExportFileName("2026-10-01", "2026-11-13"), "resolution-records-2026-10-01-to-2026-11-13.csv");
});

test("available dates use the earliest Jakarta creation date through today without mutating records", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-13T17:00:00.000Z") });
  assert.equal(availableRecordDates([]), null);
  const records = [{ createdAt: "2026-11-10T00:00:00.000Z" }, { createdAt: "2026-10-31T17:00:00.000Z" }, { createdAt: "2026-11-01T16:00:00.000Z" }];
  const original = structuredClone(records);
  assert.deepEqual(availableRecordDates(records), { start: "2026-11-01", end: "2026-11-14" });
  assert.deepEqual(records, original);
});

test("dateRangeBounds matches Warranty values and error messages", () => {
  for (const [start, end] of [["2024-02-01", "2024-02-29"], ["2026-12-31", "2027-01-01"], ["2026-11-13", "2026-11-13"], ["1000-01-01", "9999-12-31"]]) {
    assert.deepEqual(dateRangeBounds(start, end), warranty.dateRangeBounds(start, end));
  }
  assert.deepEqual(dateRangeBounds("2026-11-13", "2026-11-13"), { start: "2026-11-12T17:00:00.000Z", end: "2026-11-13T17:00:00.000Z" });
  const invalidDates = ["", "2026-00-01", "2026-13-01", "2026-02-29", "2026-04-31", "2026-1-01", "0000-01-01", "0999-01-01", "2026-11-13T00:00:00Z", "../2026-01"];
  for (const invalid of invalidDates) {
    for (const args of [[invalid, "2026-11-13"], ["2026-11-13", invalid]]) {
      assert.throws(() => dateRangeBounds(...args), { message: "Select valid start and end dates." });
      assert.throws(() => warranty.dateRangeBounds(...args), { message: "Select valid start and end dates." });
    }
  }
  for (const fn of [dateRangeBounds, warranty.dateRangeBounds]) {
    assert.throws(() => fn("2026-11-14", "2026-11-13"), { message: "End date must be on or after start date." });
  }
});

test("jakartaDate matches Warranty at midnight, leap day and year boundaries, including its default", t => {
  for (const timestamp of ["2026-11-13T16:59:59.999Z", "2026-11-13T17:00:00.000Z", "2024-02-28T17:00:00.000Z", "2026-12-31T17:00:00.000Z"]) {
    assert.equal(jakartaDate(new Date(timestamp)), warranty.jakartaDate(new Date(timestamp)));
  }
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-31T17:00:00.000Z") });
  assert.equal(jakartaDate(), "2027-01-01");
  assert.equal(jakartaDate(), warranty.jakartaDate());
});
