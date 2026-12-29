import "server-only";
import type { CareCoverageResult } from "../model/coverage";
import { getCareSession } from "./session";
import { listCareCoverages, logCareFailure } from "./store";

export async function loadCareCoverage(memberId: string): Promise<CareCoverageResult> {
  try { return { coverages: await listCareCoverages(memberId) }; }
  catch (error) { logCareFailure("coverage", error); return { coverages: [], error: "unavailable" }; }
}
export async function getMemberCareCoverage(): Promise<CareCoverageResult> {
  try {
    const session = await getCareSession();
    if (!session || session.member.mustChangePassword) return { coverages: [], error: "unauthorized" };
    return loadCareCoverage(session.member.id);
  } catch { return { coverages: [], error: "unavailable" }; }
}
