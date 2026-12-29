import { deleteResolutionRecordRoute, patchResolutionRecord } from "@/features/resolution/server/admin-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const runtime = "nodejs";

export const PATCH = whenDataServiceOnline(async (request: Request, context: { params: Promise<{ recordId: string }> }) => {
  return patchResolutionRecord(request, (await context.params).recordId);
});

export const DELETE = whenDataServiceOnline(async (request: Request, context: { params: Promise<{ recordId: string }> }) => {
  return deleteResolutionRecordRoute(request, (await context.params).recordId);
});
