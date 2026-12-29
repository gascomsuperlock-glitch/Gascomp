import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, resetDatabase } from "../../../shared/integrations/mysql/test-database.mjs";

const care = await import("./store.ts");
const { careExpiry, careToday } = await import("../model/coverage.ts");
const { mysqlRun, toSqlTime } = await import("../../../shared/integrations/mysql/server.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const hash = (letter) => letter.repeat(64);
const day = (offset) => careToday(new Date(Date.now() + offset * 86_400_000));
const age = (table, column, ms) => mysqlRun((db) => db.write(`UPDATE ${table} SET ${column} = ?`, [toSqlTime(new Date(Date.now() - ms).toISOString())]));
const addMember = (username = "member.one", change = {}) => care.insertCareMember({ name: "Synthetic Member", username, whatsapp: "0812-3456-789", orderReference: "", passwordHash: "scrypt$one", ...change });

test("a member signs in, and only the current credentials open or keep a session", async () => {
  const member = await addMember();
  assert.match(member.memberNumber, /^GC-[0-9A-F]{16}$/);
  assert.equal(member.mustChangePassword, true);
  assert.equal(await addMember("member.one", { name: "Someone else" }), null);
  const stored = await care.findCareCredentials("username", "member.one");
  assert.deepEqual(stored, { id: member.id, username: "member.one", passwordHash: "scrypt$one", version: 1, mustChangePassword: true });
  assert.equal(await care.findCareCredentials("username", "missing"), null);
  assert.equal(await care.openCareSession(member.id, 2, hash("a")), false);
  assert.equal(await care.openCareSession(member.id, 1, hash("a")), true);
  assert.deepEqual(await care.readCareSession(hash("a")), member);
  assert.equal(await care.readCareSession(hash("b")), null);
  await care.deleteCareSession(hash("a"));
  assert.equal(await care.readCareSession(hash("a")), null);
});

test("a password change keeps only its own new session; a reset ends all of them", async () => {
  const member = await addMember();
  await care.openCareSession(member.id, 1, hash("a"));
  await care.openCareSession(member.id, 1, hash("b"));
  assert.equal(await care.changeCarePassword(member.id, 1, hash("f"), "scrypt$two", hash("c")), false);
  assert.equal(await care.changeCarePassword(member.id, 1, hash("a"), "scrypt$two", hash("c")), true);
  assert.equal(await care.changeCarePassword(member.id, 1, hash("a"), "scrypt$three", hash("d")), false);
  assert.deepEqual([await care.readCareSession(hash("a")), await care.readCareSession(hash("b"))], [null, null]);
  assert.equal((await care.readCareSession(hash("c"))).mustChangePassword, false);
  assert.equal(await care.resetCarePassword(member.id, "scrypt$temporary"), true);
  assert.equal(await care.readCareSession(hash("c")), null);
  assert.deepEqual(await care.findCareCredentials("id", member.id.toUpperCase()), { id: member.id, username: "member.one", passwordHash: "scrypt$temporary", version: 3, mustChangePassword: true });
  assert.equal(await care.resetCarePassword(randomUUID(), "scrypt$temporary"), false);
});

test("a session ends after eight hours and is then removed", async () => {
  const member = await addMember();
  await care.openCareSession(member.id, 1, hash("a"));
  await age("care_sessions", "expires_at", 1000);
  assert.equal(await care.readCareSession(hash("a")), null);
  await care.openCareSession(member.id, 1, hash("b"));
  assert.deepEqual((await mysqlRun((db) => db.rows("SELECT token_hash FROM care_sessions"))).map((row) => row.token_hash), [hash("b")]);
});

test("sign-in attempts are limited per username and per address for 15 minutes", async () => {
  const attempts = await Promise.all(Array.from({ length: 8 }, () => care.consumeLoginAttempt(hash("a"), hash("1"))));
  assert.equal(attempts.filter(Boolean).length, 5);
  for (let index = 0; index < 25; index++) assert.equal(await care.consumeLoginAttempt(String(index).padStart(64, "0"), hash("1")), true);
  assert.equal(await care.consumeLoginAttempt(hash("b"), hash("1")), false);
  assert.equal(await care.consumeLoginAttempt(hash("b"), hash("2")), true);
  await age("care_login_attempts", "attempted_at", 15 * 60_000 + 1);
  assert.equal(await care.consumeLoginAttempt(hash("a"), hash("1")), true);
});

test("the member list searches names, usernames and numbers, and pages by newest first", async () => {
  const members = [];
  for (const [username, name] of [["ani_01", "Ani Contoh"], ["budi", "BUDI 100%"], ["ani.two", "Someone"]]) members.push(await addMember(username, { name }));
  const search = async (query) => (await care.findCareMembers(query, 1)).members.map(({ username }) => username).sort();
  assert.deepEqual(await search("ANI"), ["ani.two", "ani_01"]);
  assert.deepEqual(await search("ani_"), ["ani_01"]);
  assert.deepEqual(await search("budi"), ["budi"]);
  assert.deepEqual(await search(members[1].memberNumber.toLowerCase()), ["budi"]);
  const first = await care.findCareMembers("", 1, 2);
  const second = await care.findCareMembers("", 2, 2);
  assert.deepEqual([first.total, first.members.length, second.members.length], [3, 2, 1]);
  assert.equal(new Set([...first.members, ...second.members].map(({ id }) => id)).size, 3);
});

test("deleting members ends their access but keeps their coverage; one unknown ID deletes nobody", async () => {
  const [one, two] = [await addMember("one-member"), await addMember("two-member")];
  const ids = [one.id, two.id].sort();
  await care.addCarePurchase(one.id, "order-1", "Regulator", day(-1), 1);
  await care.openCareSession(one.id, 1, hash("a"));
  assert.equal((await care.deleteCareMembers([one.id, randomUUID()].sort())).error, "invalidInput");
  assert.notEqual(await care.readCareSession(hash("a")), null);
  assert.deepEqual(await care.deleteCareMembers(ids), { deletedIds: ids });
  assert.deepEqual(await care.deleteCareMembers(ids), { deletedIds: ids });
  assert.equal(await care.readCareSession(hash("a")), null);
  assert.equal(await care.openCareSession(one.id, 2, hash("b")), false);
  assert.deepEqual(await care.listCareCoverages(one.id), []);
  assert.equal((await care.findCareMembers("", 1)).total, 0);
  assert.equal(await addMember("one-member"), null);
  assert.equal(await care.addCarePurchase(one.id, "order-2", "Regulator", day(-1), 1), "invalidInput");
  assert.equal((await mysqlRun((db) => db.rows("SELECT id FROM care_purchases"))).length, 1);
});

test("coverage lasts one year per unit, ending the day before", () => {
  assert.equal(careExpiry("2026-12-29", 1), "2027-12-28");
  assert.equal(careExpiry("2024-02-29", 1), "2025-02-27");
  assert.equal(careExpiry("2024-02-29", 4), "2028-02-28");
  assert.equal(careExpiry("2026-01-01", 2), "2027-12-31");
  assert.equal(careExpiry("2026-03-01", 2), "2028-02-29");
});

test("a purchase reference is used once; the same purchase sent again is accepted", async () => {
  const [one, two] = [await addMember("one-member"), await addMember("two-member")];
  const results = await Promise.all([1, 2, 3].map(() => care.addCarePurchase(one.id, "order-1", "Regulator", day(-10), 2)));
  assert.deepEqual(results, ["ok", "ok", "ok"]);
  assert.equal(await care.addCarePurchase(one.id, "order-1", "Regulator", day(-10), 1), "duplicatePurchase");
  assert.equal(await care.addCarePurchase(two.id, "order-1", "Regulator", day(-10), 2), "duplicatePurchase");
  assert.equal(await care.addCarePurchase(randomUUID(), "order-9", "Regulator", day(-10), 2), "invalidInput");
  const [coverage] = await care.listCareCoverages(one.id);
  assert.deepEqual({ ...coverage, id: undefined }, { id: undefined, memberId: one.id, purchaseReference: "order-1", itemLabel: "Regulator", purchaseDate: day(-10), expiresOn: careExpiry(day(-10), 2), units: 2, claimLimit: 6, claimsUsed: 0, claimsRemaining: 6, status: "active", claims: [] });
});

test("claims stop at three per unit, even when they arrive together", async () => {
  const member = await addMember();
  await care.addCarePurchase(member.id, "order-1", "Regulator", day(-10), 1);
  const [{ id }] = await care.listCareCoverages(member.id);
  const reference = randomUUID();
  assert.equal(await care.recordCareClaim(member.id, id, reference, day(0)), "ok");
  assert.equal(await care.recordCareClaim(member.id, id, reference, day(0)), "ok");
  assert.equal(await care.recordCareClaim(member.id, id, reference, day(-1)), "duplicateClaim");
  const together = await Promise.all(Array.from({ length: 5 }, () => care.recordCareClaim(member.id, id, randomUUID(), day(0))));
  assert.deepEqual(together.sort(), ["coverageExhausted", "coverageExhausted", "coverageExhausted", "ok", "ok"]);
  const [coverage] = await care.listCareCoverages(member.id);
  assert.deepEqual([coverage.claimsUsed, coverage.claimsRemaining, coverage.status], [3, 0, "exhausted"]);
});

test("a claim needs its own member, a running period and a possible date", async () => {
  const [one, two] = [await addMember("one-member"), await addMember("two-member")];
  await care.addCarePurchase(one.id, "running", "Regulator", day(-10), 1);
  await care.addCarePurchase(one.id, "ended", "Regulator", day(-800), 1);
  const coverages = Object.fromEntries((await care.listCareCoverages(one.id)).map((item) => [item.purchaseReference, item]));
  assert.equal(coverages.ended.status, "expired");
  assert.equal(await care.recordCareClaim(two.id, coverages.running.id, randomUUID(), day(0)), "coverageNotFound");
  assert.equal(await care.recordCareClaim(one.id, coverages.ended.id, randomUUID(), day(0)), "coverageExpired");
  assert.equal(await care.recordCareClaim(one.id, coverages.running.id, randomUUID(), day(-11)), "invalidInput");
  assert.equal(await care.recordCareClaim(one.id, coverages.running.id, randomUUID(), day(2)), "invalidInput");
});

test("customers behind a proxy that hides their address do not lock each other out", async () => {
  for (let attempt = 0; attempt < 60; attempt++) assert.equal(await care.consumeLoginAttempt(`customer-${attempt}`, null), true);
  for (let attempt = 0; attempt < 4; attempt++) await care.consumeLoginAttempt("customer-0", null);
  assert.equal(await care.consumeLoginAttempt("customer-0", null), false);
  assert.equal(await care.consumeLoginAttempt("customer-1", hash("a")), true);
});

test("a search with letters outside ASCII finds names", async () => {
  const member = await addMember("jose.member", { name: "José Ünal" });
  for (const query of ["José", "Ünal", "jose.member", "JOSE.member", member.memberNumber.toLowerCase()]) assert.deepEqual((await care.findCareMembers(query, 1)).members, [member], query);
  assert.equal((await care.findCareMembers("Søren", 1)).total, 0);
});
