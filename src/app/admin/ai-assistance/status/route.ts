import { handleStatus } from "@/features/ai-assistance/server/handlers";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const GET = whenDataServiceOnline(handleStatus);
export const POST = whenDataServiceOnline(handleStatus);
