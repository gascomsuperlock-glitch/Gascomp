// "supabase" serves every feature. "mysql" serves only the features moved to it, so callers name
// their feature; a call without one stays closed there. Unset means offline: the public catalog
// comes from the bundled snapshot and no database request is made.
export type MysqlFeature = "admin" | "warranty" | "care-direct";

function selectedService() {
  const value = process.env.GASCOMP_DATA_SERVICE?.trim();
  return value === "supabase" || value === "mysql" ? value : null;
}

export function isMysqlService() {
  return selectedService() === "mysql";
}

export function isDataServiceOnline(feature?: MysqlFeature) {
  const service = selectedService();
  return service === "supabase" || (service === "mysql" && feature !== undefined);
}

export function dataServiceUnavailable() {
  return Response.json(
    { error: "This service is temporarily unavailable. Please contact us on WhatsApp." },
    { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "86400" } },
  );
}

// Wraps a route handler that needs the database. Offline requests are answered
// without calling the handler, so the request body is never read.
export function whenDataServiceOnline<Args extends unknown[]>(handler: (...args: Args) => Response | Promise<Response>, feature?: MysqlFeature) {
  return async (...args: Args): Promise<Response> => {
    return isDataServiceOnline(feature) ? handler(...args) : dataServiceUnavailable();
  };
}
