import { handleMessages } from "@/features/ai-assistance/server/handlers";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const GET = whenDataServiceOnline(handleMessages);
export const POST = whenDataServiceOnline(handleMessages);
