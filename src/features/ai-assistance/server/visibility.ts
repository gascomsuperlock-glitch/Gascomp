import "server-only";
import { isDataServiceOnline, isMysqlService } from "@/shared/lib/data-service";
import { isAssistanceReady, startAssistanceCleanup } from "./mysql-command";

const FRESH_MS = 15_000;
let known = { ready: false, until: 0 };
let checking: Promise<boolean> | null = null;

async function check() {
  let ready = false;
  try { ready = await isAssistanceReady(); }
  catch (error) { console.error("Assistant availability check failed", { code: (error as { code?: string } | null)?.code }); }
  known = { ready, until: Date.now() + FRESH_MS };
  return ready;
}

// The assistant takes the place of the WhatsApp button, so it only shows while it can really answer.
export async function isAssistantShown(): Promise<boolean> {
  if (isMysqlService()) startAssistanceCleanup();
  if (!isDataServiceOnline() || process.env.GASCOMP_AI_ASSISTANCE_ENABLED !== "true") return false;
  if (!isMysqlService()) return true;
  if (known.until > Date.now()) return known.ready;
  checking ??= check().finally(() => { checking = null; });
  // The first check decides; later ones run in the background so no page waits for them.
  return known.until ? known.ready : checking;
}
