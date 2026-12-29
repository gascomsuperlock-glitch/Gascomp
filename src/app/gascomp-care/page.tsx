import { connection } from "next/server";
import { CareMemberPage, CareUnavailable } from "@/features/gascomp-care/components/care-customer-page";
import { getCareAvailability, requireCareMember } from "@/features/gascomp-care/server/session";

import { getMemberCareCoverage } from "@/features/gascomp-care/server/coverage";

import { toCustomerCoverage } from "@/features/gascomp-care/model/customer-coverage";
import { DataServiceUnavailable } from "@/features/catalog/components/data-service-unavailable";
import { isDataServiceOnline } from "@/shared/lib/data-service";

export default async function GascompCarePage() {
  await connection();
  if (!isDataServiceOnline()) return <DataServiceUnavailable />;
  if (!await getCareAvailability()) return <CareUnavailable />;
  const member = await requireCareMember();
  const coverage = await getMemberCareCoverage();
  return <CareMemberPage member={member} coverage={toCustomerCoverage(coverage)} />;
}
