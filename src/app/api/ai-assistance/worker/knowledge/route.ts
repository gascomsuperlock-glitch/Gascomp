import { handleWorker } from "@/features/ai-assistance/server/handlers";
import { whenDataServiceOnline } from "@/shared/lib/data-service";
export const runtime = "nodejs";
export const POST = whenDataServiceOnline((request: Request) => handleWorker(request, "knowledge"));
