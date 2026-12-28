import { deleteCareDirectReportRoute, patchCareDirectReport } from "@/features/care-direct/server/admin-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const PATCH = whenDataServiceOnline(async (request: Request, context: { params: Promise<{ reportId: string }> }) => {
  return patchCareDirectReport(request, (await context.params).reportId);
}, "care-direct");
export const DELETE = whenDataServiceOnline(async (request: Request, context: { params: Promise<{ reportId: string }> }) => {
  return deleteCareDirectReportRoute(request, (await context.params).reportId);
}, "care-direct");
