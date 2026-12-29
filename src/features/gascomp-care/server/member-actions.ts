"use server";

import { cookies } from "next/headers";
import { getSessionCookieSecurity } from "@/shared/lib/session-cookie";
import type { CareActionState } from "../model/types";
import { createCareToken, hashCarePassword, hashCareToken, normalizeCareUsername, validCarePassword, validCareUsername, verifyCarePassword } from "./password";
import { careRequestIpKey, isCareSameOrigin, shouldLimitCareAttempts } from "./request-security";
import { changeCarePassword, consumeLoginAttempt, deleteCareSession, findCareCredentials, logCareFailure, openCareSession } from "./store";
import { CARE_SESSION_COOKIE, careSessionOptions, getCareSession, getCareSessionToken } from "./session";

// A valid fixed hash forces unknown accounts through the same expensive verification.
const dummyHash = `scrypt$32768$8$3$${"00".repeat(16)}$${"00".repeat(64)}`;
export async function loginCareAction(_previous: CareActionState, form: FormData): Promise<CareActionState> {
  if (!await isCareSameOrigin()) return { error: "unauthorized" };
  const username = normalizeCareUsername(String(form.get("username") ?? ""));
  const password = String(form.get("password") ?? "");
  if (!validCareUsername(username) || !password || password.length > 128) return { error: "invalidCredentials" };
  let mustChangePassword = false;
  try {
    if (await shouldLimitCareAttempts() && !await consumeLoginAttempt(hashCareToken(username), await careRequestIpKey())) return { error: "rateLimited" };
    const member = await findCareCredentials("username", username);
    const valid = await verifyCarePassword(password, member?.passwordHash ?? dummyHash);
    if (!member || !valid) return { error: "invalidCredentials" };
    const token = createCareToken();
    if (!await openCareSession(member.id, member.version, hashCareToken(token))) return { error: "invalidCredentials" };
    (await cookies()).set(CARE_SESSION_COOKIE, token, { ...careSessionOptions, secure: await getSessionCookieSecurity() });
    mustChangePassword = member.mustChangePassword;
  } catch (error) { logCareFailure("login", error); return { error: "unavailable" }; }
  // Forms navigate on the client: a Server Action redirect() fetches the target from this server,
  // which fails behind the Hostinger proxy and logs "failed to get redirect response".
  return { redirectTo: mustChangePassword ? "/gascomp-care/change-password" : "/gascomp-care" };
}

export async function changeCarePasswordAction(_previous: CareActionState, form: FormData): Promise<CareActionState> {
  if (!await isCareSameOrigin()) return { error: "unauthorized" };
  const currentPassword = String(form.get("currentPassword") ?? "");
  const password = String(form.get("password") ?? "");
  if (!validCarePassword(password) || !currentPassword || currentPassword.length > 128) return { error: "invalidInput" };
  if (password !== String(form.get("confirmPassword") ?? "")) return { error: "passwordMismatch" };
  if (password === currentPassword) return { error: "invalidInput" };
  try {
    const session = await getCareSession();
    const token = await getCareSessionToken();
    if (!session || !token) return { error: "unauthorized" };
    if (await shouldLimitCareAttempts() && !await consumeLoginAttempt(hashCareToken(`change:${session.member.username}`), `change:${await careRequestIpKey()}`)) return { error: "rateLimited" };
    const member = await findCareCredentials("id", session.member.id);
    if (!member) return { error: "unauthorized" };
    if (!await verifyCarePassword(currentPassword, member.passwordHash)) return { error: "currentPasswordIncorrect" };
    const newToken = createCareToken();
    if (!await changeCarePassword(member.id, member.version, hashCareToken(token), await hashCarePassword(password), hashCareToken(newToken))) return { error: "unauthorized" };
    (await cookies()).set(CARE_SESSION_COOKIE, newToken, { ...careSessionOptions, secure: await getSessionCookieSecurity() });
  } catch (error) { logCareFailure("password change", error); return { error: "unavailable" }; }
  return { redirectTo: "/gascomp-care" };
}

export async function logoutCareAction(): Promise<void> {
  if (!await isCareSameOrigin()) throw new Error("unauthorized");
  const token = await getCareSessionToken();
  if (token) await deleteCareSession(hashCareToken(token));
  (await cookies()).set(CARE_SESSION_COOKIE, "", { ...careSessionOptions, secure: await getSessionCookieSecurity(), maxAge: 0 });
}
