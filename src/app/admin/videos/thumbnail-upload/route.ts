import { createVideoThumbnailUpload } from "@/features/catalog/server/video-upload";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const POST = whenDataServiceOnline(createVideoThumbnailUpload);
