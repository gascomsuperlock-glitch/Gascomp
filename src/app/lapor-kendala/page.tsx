import { connection } from "next/server";
import type { Metadata } from "next";
import { CareDirectForm } from "@/features/care-direct/components/care-direct-form";
import { requestLanguage } from "@/shared/i18n/request-language";
import { DataServiceUnavailable } from "@/features/catalog/components/data-service-unavailable";
import { isMysqlService } from "@/shared/lib/data-service";
import { isPublicIntakeOpen } from "@/shared/storage/public-intake";
import { startUploadCleanup } from "@/shared/uploads/server/part-store";

export async function generateMetadata(): Promise<Metadata> {
  const language = await requestLanguage();
  return {
    title: language === "id" ? "Lapor Kendala — Gascomp CareDirect" : "Report an issue — Gascomp CareDirect",
    description: language === "id"
      ? "Laporkan kendala produk Gascomp untuk mendapatkan penanganan langsung dari tim CareDirect."
      : "Report a Gascomp product issue for direct assistance from the CareDirect team.",
  };
}

export default async function CareDirectPage() {
  await connection();
  if (!(await isPublicIntakeOpen("care-direct"))) return <DataServiceUnavailable />;
  const uploadInParts = isMysqlService();
  if (uploadInParts) startUploadCleanup();
  return <CareDirectForm uploadInParts={uploadInParts} />;
}
