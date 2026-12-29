import { createImageUpload } from "@/features/catalog/server/image-upload";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const POST = whenDataServiceOnline(createImageUpload);
