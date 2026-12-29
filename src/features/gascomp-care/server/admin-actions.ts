"use server";

import { getAdminSession } from "@/features/auth/server/session";
import type { CareActionState, CareMember } from "../model/types";
import { createCareTemporaryPassword, hashCarePassword, normalizeCareUsername, validCareUsername } from "./password";
import { isCareSameOrigin } from "./request-security";
import { findCareCredentials, findCareMembers, insertCareMember, logCareFailure, resetCarePassword } from "./store";

export async function listCareMembers(input: { query?: string; page?: number } = {}): Promise<{ members: CareMember[]; total: number; error?: string }> {
  if (!await getAdminSession()) return { members: [], total: 0, error: "unauthorized" };
  const page = Number.isSafeInteger(input.page) && input.page! > 0 ? Math.min(input.page!, 100000) : 1;
  const query = String(input.query ?? "").trim().slice(0, 100);
  try {
    // Only characters that can occur in a name, username or member number take part in the search.
    const safe = query.replace(/[^\p{L}\p{N} ._-]/gu, "");
    if (query && !safe) return { members: [], total: 0 };
    return await findCareMembers(safe, page);
  } catch (error) { logCareFailure("member list", error); return { members: [], total: 0, error: "unavailable" }; }
}

export async function createCareMemberAction(_previous: CareActionState, form: FormData): Promise<CareActionState> {
  if (!await getAdminSession() || !await isCareSameOrigin()) return { error: "unauthorized" };
  const name = String(form.get("name") ?? "").trim();
  const username = normalizeCareUsername(String(form.get("username") ?? ""));
  const whatsapp = String(form.get("whatsapp") ?? "").trim();
  const orderReference = String(form.get("orderReference") ?? "").trim();
  const fieldErrors: Record<string, string> = {};
  if (!name || name.length > 100) fieldErrors.name = "invalidInput";
  if (!validCareUsername(username)) fieldErrors.username = "invalidInput";
  if (!/^[+\d ()-]{6,30}$/.test(whatsapp) || whatsapp.replace(/\D/g, "").length < 6) fieldErrors.whatsapp = "invalidInput";
  if (orderReference.length > 100) fieldErrors.orderReference = "invalidInput";
  if (Object.keys(fieldErrors).length) return { error: "invalidInput", fieldErrors };
  try {
    const password = createCareTemporaryPassword();
    const member = await insertCareMember({ name, username, whatsapp, orderReference, passwordHash: await hashCarePassword(password) });
    if (!member) return { error: "duplicateUsername", fieldErrors: { username: "duplicateUsername" } };
    return { success: true, credentials: { username, password }, member };
  } catch (error) { logCareFailure("member creation", error); return { error: "unavailable" }; }
}

export async function resetCarePasswordAction(memberId: string): Promise<CareActionState> {
  if (!await getAdminSession() || !await isCareSameOrigin()) return { error: "unauthorized" };
  if (typeof memberId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(memberId)) return { error: "invalidInput" };
  try {
    const member = await findCareCredentials("id", memberId);
    if (!member) return { error: "invalidInput" };
    const password = createCareTemporaryPassword();
    if (!await resetCarePassword(memberId, await hashCarePassword(password))) return { error: "invalidInput" };
    return { success: true, credentials: { username: member.username, password } };
  } catch (error) { logCareFailure("password reset", error); return { error: "unavailable" }; }
}
