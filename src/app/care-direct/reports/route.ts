import { postCareDirectReport } from "@/features/care-direct/server/report-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const POST = whenDataServiceOnline(postCareDirectReport);
