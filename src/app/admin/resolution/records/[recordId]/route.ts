import { deleteResolutionRecordRoute, patchResolutionRecord } from "@/features/resolution/server/admin-route";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return patchResolutionRecord(request, (await context.params).recordId);
}

export async function DELETE(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return deleteResolutionRecordRoute(request, (await context.params).recordId);
}
