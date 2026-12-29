import "server-only";
import { getAdminSession } from "@/features/auth/server/session";
import { saveAdminContentAction } from "@/features/catalog/server/actions";
import { readSaveRequest } from "@/features/catalog/model/save-request-body";
import { createSaveResponse } from "@/features/catalog/model/save-response";
import { isContentChanges } from "@/features/catalog/model/content-changes";
import { isMysqlService } from "@/shared/lib/data-service";
import { isTrustedOrigin } from "@/shared/lib/request-guard";

// Photos and videos are uploaded separately, so only text arrives here.
const MAX_MYSQL_SAVE_BYTES = 2 * 1024 * 1024;

export async function handleContentSave(request: Request) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  const requestBytes = Number(request.headers.get("content-length")) || undefined;
  console.info("Admin content save received", {
    requestId,
    requestBytes,
  });
  const reply = (body: unknown, status: number, products?: number) => {
    console.info("Admin content save completed", {
      requestId,
      status,
      durationMs: Date.now() - startedAt,
      requestBytes,
      products,
    });
    const response = createSaveResponse(body, status);
    response.headers.set("X-Gascomp-Save-Request-Id", requestId);
    return response;
  };
  // Reject cross-site writes even when a browser includes the session cookie.
  if (!isTrustedOrigin(request)) {
    return reply({ success: false, error: "The save request origin is not allowed." }, 403);
  }
  if (!(await getAdminSession())) {
    return reply({ success: false, error: "Your admin session has expired. Sign in again." }, 401);
  }
  const parsed = await readSaveRequest(request, isMysqlService() ? MAX_MYSQL_SAVE_BYTES : undefined);
  if (!parsed.success) return reply(parsed, parsed.status);
  const result = await saveAdminContentAction(parsed.content);
  if (result.success && isContentChanges(parsed.content)) {
    const changedIds = new Set(parsed.content.products.map((product) => product.id));
    return reply({
      success: true,
      mode: "changes",
      content: { ...result.content, products: result.content.products.filter((product) => changedIds.has(product.id)) },
    }, 200, changedIds.size);
  }
  return reply(result, result.success ? 200 : 422, parsed.content.products.length);
}
