import { createServer } from "node:http";

// Stands in for Supabase in the browser tests and refuses every request at once, so the app serves
// its bundled catalog. A closed port would not do: the client retries lost connections for seven
// seconds on every page. Status 400 is not retried.
createServer((request, response) => {
  request.resume();
  response.writeHead(400, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ message: "The browser tests have no database." }));
}).listen(3101, "127.0.0.1");
