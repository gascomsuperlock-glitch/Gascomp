import { postUploadPart } from "@/shared/uploads/server/part-route";
import { whenPublicIntakeOpen } from "@/shared/storage/public-intake";

export const runtime = "nodejs";
export const POST = whenPublicIntakeOpen(postUploadPart);
