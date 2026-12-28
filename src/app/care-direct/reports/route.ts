import { postCareDirectReport } from "@/features/care-direct/server/report-route";
import { whenPublicIntakeOpen } from "@/shared/storage/public-intake";
export const runtime = "nodejs";
export const POST = whenPublicIntakeOpen("care-direct", postCareDirectReport);
