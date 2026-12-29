import { handleContentSave } from "@/features/catalog/server/save-handler";
import { handleContentReadback } from "@/features/catalog/server/save-readback-handler";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const POST = whenDataServiceOnline(handleContentSave);
export const GET = whenDataServiceOnline(handleContentReadback);
