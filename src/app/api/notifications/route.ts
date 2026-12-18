import type { AppNotification } from "@/lib/types";
import { listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { docToPlain } from "@/lib/server/collections";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";
import { listNotificationDocs } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requirePermission(request, "notifications.view");
    const query = parseQuery(request, listQuerySchema);
    const limit = query.limit ?? 20;
    const docs = await listNotificationDocs(user.role, 80);
    const all = docs.map((doc) => ({
      ...docToPlain<AppNotification>(doc),
      read: ((doc.get("readBy") ?? []) as string[]).includes(user.uid),
    }));
    const start = query.cursor ? all.findIndex((item) => item.id === query.cursor) + 1 : 0;
    const items = all.slice(Math.max(0, start), Math.max(0, start) + limit);
    return ok({
      items,
      nextCursor: all[Math.max(0, start) + limit] ? items[items.length - 1]?.id ?? null : null,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
