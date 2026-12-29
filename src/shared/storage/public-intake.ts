import "server-only";
import { dataServiceUnavailable, isDataServiceOnline, isMysqlService, type MysqlFeature } from "@/shared/lib/data-service";
import { filesSurvivedDeployment } from "./private-files";

// Customers may send evidence only after an earlier deployment's file was found again. Otherwise
// the next deployment could delete the evidence of tickets that stay in the database.
export async function isPublicIntakeOpen(feature: MysqlFeature) {
  if (!isDataServiceOnline(feature)) return false;
  if (!isMysqlService()) return true;
  try { return await filesSurvivedDeployment(); }
  catch (error) {
    console.error("Private file storage check failed; public forms stay closed.", error);
    return false;
  }
}

export function whenPublicIntakeOpen<Args extends unknown[]>(feature: MysqlFeature, handler: (...args: Args) => Response | Promise<Response>) {
  return async (...args: Args): Promise<Response> => await isPublicIntakeOpen(feature) ? handler(...args) : dataServiceUnavailable();
}
