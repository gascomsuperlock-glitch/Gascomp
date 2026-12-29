// "mysql" and "supabase" serve every feature. Unset means offline: the public catalog comes from the
// bundled snapshot and no database request is made.
function selectedService() {
  const value = process.env.GASCOMP_DATA_SERVICE?.trim();
  return value === "supabase" || value === "mysql" ? value : null;
}

export function isMysqlService() {
  return selectedService() === "mysql";
}

export function isSupabaseService() {
  return selectedService() === "supabase";
}

export function isDataServiceOnline() {
  return selectedService() !== null;
}

export function dataServiceUnavailable() {
  return Response.json(
    { error: "This service is temporarily unavailable. Please contact us on WhatsApp." },
    { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "86400" } },
  );
}

// Wraps a route handler that needs the database. Offline requests are answered
// without calling the handler, so the request body is never read.
export function whenDataServiceOnline<Args extends unknown[]>(handler: (...args: Args) => Response | Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    return isDataServiceOnline() ? handler(...args) : dataServiceUnavailable();
  };
}
