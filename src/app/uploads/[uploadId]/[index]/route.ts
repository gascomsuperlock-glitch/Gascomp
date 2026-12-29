import { postUploadPart } from "@/shared/uploads/server/part-route";
import { whenPublicIntakeOpen } from "@/shared/storage/public-intake";

export const runtime = "nodejs";
// Both public forms open and close together, so one of them stands for both here.
export const POST = whenPublicIntakeOpen("warranty", postUploadPart);
