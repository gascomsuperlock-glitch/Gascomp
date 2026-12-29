"use server";

import { getAdminSession } from "@/features/auth/server/session";
import { careToday, normalizeCareReference, validCareDate, validCareId, validCareReference, type CareCoverageActionState, type CareCoverageResult } from "../model/coverage";
import { loadCareCoverage } from "./coverage";
import { isCareSameOrigin } from "./request-security";
import { addCarePurchase, logCareFailure, recordCareClaim } from "./store";

export async function listCareCoverage(memberId: string): Promise<CareCoverageResult> {
  if (!await getAdminSession()) return { coverages: [], error: "unauthorized" };
  if (typeof memberId !== "string" || !validCareId(memberId)) return { coverages: [], error: "invalidInput" };
  return loadCareCoverage(memberId);
}
const resultErrors = new Set(["invalidInput", "duplicatePurchase", "duplicateClaim", "coverageExpired", "coverageExhausted", "coverageNotFound"]);
async function coverageResult(mutation: Promise<string>): Promise<CareCoverageActionState> {
  try {
    const result = await mutation;
    return result === "ok" ? { success: true } : { error: resultErrors.has(result) ? result : "unavailable" };
  } catch (error) { logCareFailure("coverage change", error); return { error: "unavailable" }; }
}
export async function addCarePurchaseAction(_previous: CareCoverageActionState, form: FormData): Promise<CareCoverageActionState> {
  if (!await getAdminSession() || !await isCareSameOrigin()) return { error: "unauthorized" };
  const memberId = String(form.get("memberId") ?? "");
  const purchaseReference = normalizeCareReference(String(form.get("purchaseReference") ?? ""));
  const itemLabel = String(form.get("itemLabel") ?? "").trim();
  const purchaseDate = String(form.get("purchaseDate") ?? "");
  const unitsText = String(form.get("units") ?? "");
  const units = Number(unitsText);
  if (!validCareId(memberId) || !validCareReference(purchaseReference) || !itemLabel || itemLabel.length > 200 || !validCareDate(purchaseDate) || purchaseDate > careToday() || !/^\d+$/.test(unitsText) || !Number.isInteger(units) || units < 1 || units > 10) return { error: "invalidInput" };
  return coverageResult(addCarePurchase(memberId, purchaseReference, itemLabel, purchaseDate, units));
}
export async function recordCareClaimAction(_previous: CareCoverageActionState, form: FormData): Promise<CareCoverageActionState> {
  if (!await getAdminSession() || !await isCareSameOrigin()) return { error: "unauthorized" };
  const memberId = String(form.get("memberId") ?? "");
  const coverageId = String(form.get("coverageId") ?? "");
  const requestId = String(form.get("requestId") ?? "").toLowerCase();
  if (!validCareId(memberId) || !validCareId(coverageId) || !validCareId(requestId)) return { error: "invalidInput" };
  return coverageResult(recordCareClaim(memberId, coverageId, requestId, careToday()));
}
