// The database is used only when explicitly enabled. Unset means offline: the public
// catalog comes from the bundled snapshot and no Supabase request is made.
export function isDataServiceOnline() {
  return process.env.GASCOMP_DATA_SERVICE?.trim() === "supabase";
}

// Wraps a route handler that needs the database. Offline requests are answered
// without calling the handler, so the request body is never read.
export function whenDataServiceOnline<Args extends unknown[]>(handler: (...args: Args) => Response | Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    if (isDataServiceOnline()) return handler(...args);
    return Response.json(
      { error: "This service is temporarily unavailable. Please contact us on WhatsApp." },
      { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "86400" } },
    );
  };
}
