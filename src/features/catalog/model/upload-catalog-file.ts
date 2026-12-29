import { submitInParts } from "@/shared/uploads/part-uploader";

type Answer = { success?: boolean; error?: string; publicUrl?: string; storagePath?: string };

async function finish(endpoint: string, form: FormData, signal: AbortSignal): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(endpoint, { method: "POST", credentials: "same-origin", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]), headers: { Accept: "application/json" }, body: form });
  } catch { return { error: "The upload lost its connection. Retry the upload." }; }
  if (!response.headers.get("content-type")?.includes("application/json")) return { error: `The upload service returned HTTP ${response.status}. Retry the upload.` };
  return response.json();
}

// Sends the file in small parts, then lets the server store it in the catalog.
export async function uploadCatalogFile(endpoint: string, file: File, productId: string, signal: AbortSignal, onProgress: (percent: number) => void): Promise<{ publicUrl: string; storagePath: string }> {
  const form = new FormData();
  form.append("productId", productId);
  form.append("file", file);
  const answer = await submitInParts<Answer>(form, ({ percent }) => onProgress(percent), (ready) => finish(endpoint, ready, signal), signal) as Answer;
  if (signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
  if (!answer.success || !answer.publicUrl || !answer.storagePath) throw new Error(answer.error ?? "The upload service returned an invalid response.");
  return { publicUrl: answer.publicUrl, storagePath: answer.storagePath };
}
