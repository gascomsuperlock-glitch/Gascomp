import { connection } from "next/server";
import { redirect } from "next/navigation";
import { CarePasswordForm, CareUnavailable } from "@/features/gascomp-care/components/care-customer-page";
import { getCareAvailability, getCareSession } from "@/features/gascomp-care/server/session";
import { DataServiceUnavailable } from "@/features/catalog/components/data-service-unavailable";
import { isDataServiceOnline } from "@/shared/lib/data-service";

export default async function GascompCareChangePasswordPage() {
  await connection();
  if (!isDataServiceOnline()) return <DataServiceUnavailable />;
  if (!await getCareAvailability()) return <CareUnavailable />;
  const session = await getCareSession();
  if (!session) redirect("/gascomp-care/login");
  return <CarePasswordForm mustChangePassword={session.member.mustChangePassword} />;
}
