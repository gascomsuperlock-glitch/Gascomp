import { getResolutionExport } from "@/features/resolution/server/admin-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const runtime = "nodejs";
export const GET = whenDataServiceOnline(getResolutionExport);
