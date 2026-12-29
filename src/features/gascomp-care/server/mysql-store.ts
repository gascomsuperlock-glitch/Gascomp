import "server-only";
import { randomUUID } from "node:crypto";
import { fromSqlTime, isDuplicateKey, mysqlRun, mysqlTransaction, toSqlTime, type MysqlRunner } from "@/shared/integrations/mysql/server";
import { careExpiry, careToday, type CareCoverage } from "../model/coverage";
import type { CareMember } from "../model/types";
import type { CareCredentials, NewCareMember } from "./store";

// Every transaction locks its rows first and reads the rest afterwards, so it never decides on data
// from before the lock. Writers of one member take the member lock before a purchase lock.
const ATTEMPT_WINDOW_MS = 15 * 60_000;
const SESSION_MS = 8 * 60 * 60_000;
// Customers whose address the proxy hides share this key, and therefore a much higher limit.
const UNKNOWN_IP = "0".repeat(64);
const MEMBER_COLUMNS = "id, member_number, name, username, whatsapp, order_reference, created_at, must_change_password";
const now = (offset = 0) => toSqlTime(new Date(Date.now() + offset).toISOString());

function toMember(row: Record<string, unknown>): CareMember {
  return {
    id: String(row.id), memberNumber: String(row.member_number), name: String(row.name), username: String(row.username), whatsapp: String(row.whatsapp),
    orderReference: String(row.order_reference), createdAt: fromSqlTime(row.created_at), mustChangePassword: Number(row.must_change_password) === 1,
  };
}

async function lockMember(db: MysqlRunner, id: string) {
  const [row] = await db.rows("SELECT credential_version FROM care_members WHERE id = ? AND deleted_at IS NULL FOR UPDATE", [id.toLowerCase()]);
  return row ? Number(row.credential_version) : null;
}

const insertSession = (db: MysqlRunner, tokenHash: string, memberId: string, version: number) =>
  db.write("INSERT INTO care_sessions (token_hash, member_id, credential_version, expires_at) VALUES (?, ?, ?, ?)", [tokenHash, memberId.toLowerCase(), version, now(SESSION_MS)]);

// Counting and recording must not interleave with another attempt, so all attempts share one lock.
export function consumeLoginAttempt(usernameKey: string, ipKey: string | null): Promise<boolean> {
  return mysqlTransaction(async (db) => {
    await db.rows("SELECT name FROM app_locks WHERE name = 'care-login' FOR UPDATE");
    await db.write("DELETE FROM care_login_attempts WHERE attempted_at <= ?", [now(-ATTEMPT_WINDOW_MS)]);
    const [byUsername] = await db.rows("SELECT COUNT(*) AS used FROM care_login_attempts WHERE username_key = ?", [usernameKey]);
    const [byIp] = await db.rows("SELECT COUNT(*) AS used FROM care_login_attempts WHERE ip_key = ?", [ipKey ?? UNKNOWN_IP]);
    if (Number(byUsername.used) >= 5 || Number(byIp.used) >= (ipKey ? 30 : 300)) return false;
    await db.write("INSERT INTO care_login_attempts (username_key, ip_key, attempted_at) VALUES (?, ?, ?)", [usernameKey, ipKey ?? UNKNOWN_IP, now()]);
    return true;
  });
}

export async function findCredentials(field: "id" | "username", value: string): Promise<CareCredentials | null> {
  const [row] = await mysqlRun((db) => db.rows(`SELECT id, username, password_hash, credential_version, must_change_password FROM care_members WHERE ${field} = ? AND deleted_at IS NULL`, [value.toLowerCase()]));
  return row ? { id: String(row.id), username: String(row.username), passwordHash: String(row.password_hash), version: Number(row.credential_version), mustChangePassword: Number(row.must_change_password) === 1 } : null;
}

export async function openSession(memberId: string, version: number, tokenHash: string): Promise<boolean> {
  const opened = await mysqlTransaction(async (db) => {
    if (await lockMember(db, memberId) !== version) return false;
    await insertSession(db, tokenHash, memberId, version);
    return true;
  });
  // On its own: inside the transaction this range delete could deadlock with other logins.
  if (opened) await mysqlRun((db) => db.write("DELETE FROM care_sessions WHERE expires_at <= ?", [now()])).catch(() => console.error("Expired GascompCare sessions could not be removed."));
  return opened;
}

export async function readSession(tokenHash: string): Promise<CareMember | null> {
  const [row] = await mysqlRun((db) => db.rows(`SELECT ${MEMBER_COLUMNS.split(", ").map((column) => `m.${column}`).join(", ")} FROM care_sessions s JOIN care_members m ON m.id = s.member_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND s.credential_version = m.credential_version AND m.deleted_at IS NULL`, [tokenHash, now()]));
  return row ? toMember(row) : null;
}

export async function deleteSession(tokenHash: string) {
  await mysqlRun((db) => db.write("DELETE FROM care_sessions WHERE token_hash = ?", [tokenHash]));
}

export function resetPassword(memberId: string, passwordHash: string): Promise<boolean> {
  return mysqlTransaction(async (db) => {
    const version = await lockMember(db, memberId);
    if (version === null) return false;
    await db.write("UPDATE care_members SET password_hash = ?, credential_version = ?, must_change_password = 1 WHERE id = ?", [passwordHash, version + 1, memberId.toLowerCase()]);
    await db.write("DELETE FROM care_sessions WHERE member_id = ?", [memberId.toLowerCase()]);
    return true;
  });
}

export function changePassword(memberId: string, version: number, tokenHash: string, passwordHash: string, newTokenHash: string): Promise<boolean> {
  const id = memberId.toLowerCase();
  return mysqlTransaction(async (db) => {
    if (await lockMember(db, id) !== version) return false;
    const [session] = await db.rows("SELECT token_hash FROM care_sessions WHERE token_hash = ? AND member_id = ? AND credential_version = ? AND expires_at > ?", [tokenHash, id, version, now()]);
    if (!session) return false;
    await db.write("UPDATE care_members SET password_hash = ?, credential_version = ?, must_change_password = 0 WHERE id = ?", [passwordHash, version + 1, id]);
    await insertSession(db, newTokenHash, id, version + 1);
    await db.write("DELETE FROM care_sessions WHERE member_id = ? AND token_hash <> ?", [id, newTokenHash]);
    return true;
  });
}

export async function listMembers(query: string, page: number, pageSize: number): Promise<{ members: CareMember[]; total: number }> {
  const pattern = `%${query.replace(/[!%_]/g, "!$&")}%`;
  // Usernames are stored in lower case and member numbers in upper case. Both columns are ASCII, and
  // MariaDB refuses to compare them with other letters.
  const [where, values] = !query ? ["", []]
    : /^[\x20-\x7e]+$/.test(query) ? [" AND (name LIKE ? ESCAPE '!' OR username LIKE ? ESCAPE '!' OR member_number LIKE ? ESCAPE '!')", [pattern, pattern.toLowerCase(), pattern.toUpperCase()]]
    : [" AND name LIKE ? ESCAPE '!'", [pattern]];
  return mysqlRun(async (db) => {
    const [count] = await db.rows(`SELECT COUNT(*) AS total FROM care_members WHERE deleted_at IS NULL${where}`, values);
    const rows = await db.rows(`SELECT ${MEMBER_COLUMNS} FROM care_members WHERE deleted_at IS NULL${where} ORDER BY created_at DESC, id DESC LIMIT ${Math.trunc(pageSize)} OFFSET ${Math.trunc((page - 1) * pageSize)}`, values);
    return { members: rows.map(toMember), total: Number(count.total) };
  });
}

// Returns null when the username is taken, also by a deleted member.
export async function insertMember(member: NewCareMember): Promise<CareMember | null> {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const memberNumber = `GC-${randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
  try {
    await mysqlTransaction((db) => db.write(`INSERT INTO care_members (id, member_number, name, username, whatsapp, order_reference, password_hash, credential_version, must_change_password, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`, [id, memberNumber, member.name, member.username, member.whatsapp, member.orderReference, member.passwordHash, toSqlTime(createdAt)]));
  } catch (error) {
    if (isDuplicateKey(error, "care_members_username")) return null;
    throw error;
  }
  return { id, memberNumber, name: member.name, username: member.username, whatsapp: member.whatsapp, orderReference: member.orderReference, createdAt, mustChangePassword: true };
}

// Keeps the member, purchases and claims; only the access is removed. All or none are deleted.
export function deleteMembers(ids: string[]): Promise<{ deletedIds: string[]; error?: string }> {
  const marks = ids.map(() => "?").join(", ");
  return mysqlTransaction(async (db) => {
    const found = await db.rows(`SELECT id FROM care_members WHERE id IN (${marks}) ORDER BY id FOR UPDATE`, ids);
    if (found.length !== ids.length) return { deletedIds: [], error: "invalidInput" };
    await db.write(`UPDATE care_members SET deleted_at = ?, credential_version = credential_version + 1 WHERE id IN (${marks}) AND deleted_at IS NULL`, [now(), ...ids]);
    await db.write(`DELETE FROM care_sessions WHERE member_id IN (${marks})`, ids);
    return { deletedIds: ids };
  });
}

export function addPurchase(memberId: string, reference: string, itemLabel: string, purchaseDate: string, units: number): Promise<string> {
  const id = memberId.toLowerCase();
  return mysqlTransaction(async (db) => {
    if (await lockMember(db, id) === null) return "invalidInput";
    try {
      await db.write("INSERT INTO care_purchases (id, member_id, purchase_reference, item_label, purchase_date, units, expires_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [randomUUID(), id, reference, itemLabel, purchaseDate, units, careExpiry(purchaseDate, units), now()]);
      return "ok";
    } catch (error) { if (!isDuplicateKey(error, "care_purchases_reference")) throw error; }
    const [existing] = await db.rows("SELECT member_id, item_label, purchase_date, units FROM care_purchases WHERE purchase_reference = ? LOCK IN SHARE MODE", [reference]);
    const same = existing && existing.member_id === id && existing.item_label === itemLabel && existing.purchase_date === purchaseDate && Number(existing.units) === units;
    return same ? "ok" : "duplicatePurchase";
  });
}

export function recordClaim(memberId: string, coverageId: string, reference: string, usedOn: string): Promise<string> {
  const purchaseId = coverageId.toLowerCase();
  return mysqlTransaction(async (db) => {
    const today = careToday();
    if (usedOn > today) return "invalidInput";
    if (await lockMember(db, memberId) === null) return "coverageNotFound";
    const [coverage] = await db.rows("SELECT purchase_date, expires_on, units FROM care_purchases WHERE id = ? AND member_id = ? FOR UPDATE", [purchaseId, memberId.toLowerCase()]);
    if (!coverage) return "coverageNotFound";
    const [existing] = await db.rows("SELECT coverage_id, used_on FROM care_claims WHERE reference = ?", [reference]);
    if (existing) return existing.coverage_id === purchaseId && existing.used_on === usedOn ? "ok" : "duplicateClaim";
    if (today > coverage.expires_on) return "coverageExpired";
    if (usedOn < coverage.purchase_date || usedOn > coverage.expires_on) return "invalidInput";
    const [claims] = await db.rows("SELECT COUNT(*) AS used FROM care_claims WHERE coverage_id = ?", [purchaseId]);
    if (Number(claims.used) >= Number(coverage.units) * 3) return "coverageExhausted";
    try { await db.write("INSERT INTO care_claims (id, coverage_id, reference, used_on, created_at) VALUES (?, ?, ?, ?, ?)", [randomUUID(), purchaseId, reference, usedOn, now()]); }
    catch (error) { if (isDuplicateKey(error, "care_claims_reference")) return "duplicateClaim"; throw error; }
    return "ok";
  });
}

export async function listCoverage(memberId: string): Promise<CareCoverage[]> {
  const id = memberId.toLowerCase();
  const [purchases, claims] = await mysqlRun(async (db) => [
    await db.rows("SELECT p.* FROM care_purchases p JOIN care_members m ON m.id = p.member_id WHERE p.member_id = ? AND m.deleted_at IS NULL ORDER BY p.purchase_date DESC, p.id", [id]),
    await db.rows("SELECT c.id, c.coverage_id, c.reference, c.used_on FROM care_claims c JOIN care_purchases p ON p.id = c.coverage_id WHERE p.member_id = ? ORDER BY c.used_on DESC, c.id", [id]),
  ]);
  const today = careToday();
  return purchases.map((row): CareCoverage => {
    const units = Number(row.units);
    const used = claims.filter((claim) => claim.coverage_id === row.id);
    return {
      id: String(row.id), memberId: id, purchaseReference: String(row.purchase_reference), itemLabel: String(row.item_label),
      purchaseDate: String(row.purchase_date), expiresOn: String(row.expires_on), units, claimLimit: units * 3, claimsUsed: used.length, claimsRemaining: Math.max(0, units * 3 - used.length),
      status: today > row.expires_on ? "expired" : used.length >= units * 3 ? "exhausted" : "active",
      claims: used.map((claim) => ({ id: String(claim.id), reference: String(claim.reference), usedOn: String(claim.used_on) })),
    };
  });
}

export async function isReady() {
  await mysqlRun((db) => db.rows("SELECT id FROM care_members LIMIT 1"));
  return true;
}
