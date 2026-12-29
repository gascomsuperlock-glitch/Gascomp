import { getCareDirectReports } from "@/features/care-direct/server/admin-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const GET = whenDataServiceOnline(getCareDirectReports, "care-direct");
