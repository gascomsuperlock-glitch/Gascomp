import { handleSession } from "@/features/ai-assistance/server/handlers";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const POST = whenDataServiceOnline(handleSession);
