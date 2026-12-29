import "server-only";
import { isMysqlService } from "@/shared/lib/data-service";
import type { CareCoverage } from "../model/coverage";
import type { CareMember } from "../model/types";
import { careDatabase, memberColumns, toCareMember } from "./database";
import * as mysql from "./mysql-store";
import { hashCareToken } from "./password";

export type CareCredentials = { id: string; username: string; passwordHash: string; version: number; mustChangePassword: boolean };
export type NewCareMember = { name: string; username: string; whatsapp: string; orderReference: string; passwordHash: string };

export const logCareFailure = (operation: string, error: unknown) =>
  console.error(`GascompCare ${operation} failed`, { code: (error as { code?: string } | null)?.code });

// Every function throws when storage is unavailable; callers answer with their own "unavailable" state.
async function call<T>(name: string, parameters: Record<string, unknown>): Promise<T> {
  const { data, error } = await careDatabase().rpc(name, parameters);
  if (error) throw new Error("unavailable");
  return data as T;
}

export async function consumeLoginAttempt(usernameKey: string, ipKey: string | null): Promise<boolean> {
  if (isMysqlService()) return mysql.consumeLoginAttempt(usernameKey, ipKey);
  return Boolean(await call("care_consume_login_attempt", { p_username_key: usernameKey, p_ip_key: ipKey ?? hashCareToken("unknown") }));
}

export async function findCareCredentials(field: "id" | "username", value: string): Promise<CareCredentials | null> {
  if (isMysqlService()) return mysql.findCredentials(field, value);
  const { data, error } = await careDatabase().from("care_members").select("id,username,password_hash,credential_version,must_change_password").eq(field, value).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("unavailable");
  return data ? { id: data.id, username: data.username, passwordHash: data.password_hash, version: data.credential_version, mustChangePassword: data.must_change_password } : null;
}

export async function openCareSession(memberId: string, version: number, tokenHash: string): Promise<boolean> {
  if (isMysqlService()) return mysql.openSession(memberId, version, tokenHash);
  return Boolean(await call("care_open_session", { p_member_id: memberId, p_version: version, p_token_hash: tokenHash }));
}

export async function readCareSession(tokenHash: string): Promise<CareMember | null> {
  if (isMysqlService()) return mysql.readSession(tokenHash);
  const rows = await call<Record<string, unknown>[] | null>("care_read_session", { p_token_hash: tokenHash });
  return rows?.length ? toCareMember(rows[0]) : null;
}

export async function deleteCareSession(tokenHash: string) {
  if (isMysqlService()) return mysql.deleteSession(tokenHash);
  const { error } = await careDatabase().from("care_sessions").delete().eq("token_hash", tokenHash);
  if (error) throw new Error("unavailable");
}

export async function resetCarePassword(memberId: string, passwordHash: string): Promise<boolean> {
  if (isMysqlService()) return mysql.resetPassword(memberId, passwordHash);
  return Boolean(await call("care_reset_password", { p_member_id: memberId, p_password_hash: passwordHash }));
}

export async function changeCarePassword(memberId: string, version: number, tokenHash: string, passwordHash: string, newTokenHash: string): Promise<boolean> {
  if (isMysqlService()) return mysql.changePassword(memberId, version, tokenHash, passwordHash, newTokenHash);
  return Boolean(await call("care_change_password", { p_member_id: memberId, p_version: version, p_token_hash: tokenHash, p_password_hash: passwordHash, p_new_token_hash: newTokenHash }));
}

export async function findCareMembers(query: string, page: number, pageSize = 20): Promise<{ members: CareMember[]; total: number }> {
  if (isMysqlService()) return mysql.listMembers(query, page, pageSize);
  let request = careDatabase().from("care_members").select(memberColumns, { count: "exact" }).is("deleted_at", null).order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  if (query) {
    // Escape LIKE wildcards before interpolation; the caller already removed PostgREST expression syntax.
    const safe = query.replace(/[_%]/g, "\\$&");
    request = request.or(`name.ilike.%${safe}%,username.ilike.%${safe}%,member_number.ilike.%${safe}%`);
  }
  const { data, count, error } = await request;
  if (error) throw new Error("unavailable");
  return { members: (data ?? []).map(toCareMember), total: count ?? 0 };
}

// Returns null when the username is taken.
export async function insertCareMember(member: NewCareMember): Promise<CareMember | null> {
  if (isMysqlService()) return mysql.insertMember(member);
  const { data, error } = await careDatabase().from("care_members").insert({ name: member.name, username: member.username, whatsapp: member.whatsapp, order_reference: member.orderReference, password_hash: member.passwordHash }).select(memberColumns).single();
  if (error?.code === "23505") return null;
  if (error || !data) throw new Error("unavailable");
  return toCareMember(data);
}

export async function deleteCareMembers(ids: string[]): Promise<{ deletedIds?: unknown; error?: unknown } | null> {
  if (isMysqlService()) return mysql.deleteMembers(ids);
  return call("care_delete_members", { p_member_ids: ids });
}

export async function addCarePurchase(memberId: string, reference: string, itemLabel: string, purchaseDate: string, units: number): Promise<string> {
  if (isMysqlService()) return mysql.addPurchase(memberId, reference, itemLabel, purchaseDate, units);
  return call("care_add_purchase", { p_member_id: memberId, p_purchase_reference: reference, p_item_label: itemLabel, p_purchase_date: purchaseDate, p_units: units });
}

export async function recordCareClaim(memberId: string, coverageId: string, reference: string, usedOn: string): Promise<string> {
  if (isMysqlService()) return mysql.recordClaim(memberId, coverageId, reference, usedOn);
  return call("care_record_claim", { p_member_id: memberId, p_coverage_id: coverageId, p_reference: reference, p_used_on: usedOn });
}

export async function listCareCoverages(memberId: string): Promise<CareCoverage[]> {
  if (isMysqlService()) return mysql.listCoverage(memberId);
  const data = await call<unknown>("care_list_coverage", { p_member_id: memberId });
  if (!Array.isArray(data)) throw new Error("unavailable");
  return data;
}

export async function getCareAvailability(): Promise<boolean> {
  try { return isMysqlService() ? await mysql.isReady() : await call("care_schema_ready", {}) === true; }
  catch { return false; }
}
