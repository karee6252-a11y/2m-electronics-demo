import { requirePermission } from "@/lib/server/auth";
import { handleRouteError, ok } from "@/lib/server/http";
import { listNotificationDocs } from "@/lib/server/notifications";
import { withReadEstimate } from "@/lib/server/observability";
import { readUnreadCount, setUnreadCount } from "@/lib/server/unread-counter";
import { unreadFromRecentDocs } from "@/lib/unread-math";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SEED_WINDOW = 40;

/**
 * عداد غير مقروء من مستند واحد.
 * إن لم يوجد العداد: تهيئة توافقية من آخر 40 إشعارًا فقط مع mayUndercount=true.
 * لا يوجد مسح تاريخي كامل تلقائي.
 */
export async function GET(request: Request) {
  return withReadEstimate("/api/notifications/unread-count", 2, async () => {
    try {
      const user = await requirePermission(request, "notifications.view");
      const stored = await readUnreadCount(user.uid);
      if (stored != null) {
        return ok({ count: stored, initialized: true, mayUndercount: false, source: "counter" });
      }

      const docs = await listNotificationDocs(user.role, SEED_WINDOW);
      const count = unreadFromRecentDocs(
        docs.map((doc) => ((doc.get("readBy") ?? []) as string[]).includes(user.uid)),
      );
      await setUnreadCount(user.uid, count, "seed-recent-40");
      return ok({
        count,
        initialized: true,
        mayUndercount: true,
        source: "seed-recent-40",
      });
    } catch (error) {
      return handleRouteError(error);
    }
  });
}
