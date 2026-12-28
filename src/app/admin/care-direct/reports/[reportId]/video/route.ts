import { getCareDirectVideo } from "@/features/care-direct/server/admin-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const GET = whenDataServiceOnline(async (request: Request, context: { params: Promise<{ reportId: string }> }) => {
  return getCareDirectVideo(request, (await context.params).reportId);
}, "care-direct");
export const HEAD = GET;
