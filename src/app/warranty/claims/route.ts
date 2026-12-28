import { postWarrantyClaim } from "@/features/warranty/server/claim-route";
import { whenPublicIntakeOpen } from "@/shared/storage/public-intake";

export const runtime = "nodejs";
export const POST = whenPublicIntakeOpen("warranty", postWarrantyClaim);
