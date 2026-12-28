import { postWarrantyClaim } from "@/features/warranty/server/claim-route";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const runtime = "nodejs";
export const POST = whenDataServiceOnline(postWarrantyClaim);
