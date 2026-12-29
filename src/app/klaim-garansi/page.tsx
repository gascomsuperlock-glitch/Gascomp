import { connection } from "next/server";
import type { Metadata } from "next";
import { WarrantyClaimPage as WarrantyClaimPageContent } from "@/features/warranty/components/warranty-claim-page";
import { DataServiceUnavailable } from "@/features/catalog/components/data-service-unavailable";
import { isMysqlService } from "@/shared/lib/data-service";
import { isPublicIntakeOpen } from "@/shared/storage/public-intake";
import { startUploadCleanup } from "@/shared/uploads/server/part-store";

export const metadata: Metadata = {
  title: "Warranty Claim",
  description: "Submit a warranty claim for a Gascomp product.",
};

export default async function WarrantyClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ sku?: string | string[]; product?: string | string[] }>;
}) {
  const query = await searchParams;
  const defaultSku = typeof query.sku === "string" ? query.sku.slice(0, 80) : "";
  const defaultProduct = typeof query.product === "string" ? query.product.slice(0, 180) : "";

  await connection();
  if (!(await isPublicIntakeOpen("warranty"))) return <DataServiceUnavailable productName={defaultProduct || undefined} />;

  const uploadInParts = isMysqlService();
  if (uploadInParts) startUploadCleanup();
  return <WarrantyClaimPageContent defaultProduct={defaultProduct} defaultSku={defaultSku} uploadInParts={uploadInParts} />;
}
