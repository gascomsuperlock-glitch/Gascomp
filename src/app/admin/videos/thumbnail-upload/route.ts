import { handleCatalogUpload } from "@/features/catalog/server/catalog-upload";
import { whenDataServiceOnline } from "@/shared/lib/data-service";

export const POST = whenDataServiceOnline((request: Request) => handleCatalogUpload(request, "thumbnail"));
