import { listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { listHeldDeviceAlertsPage, notifyHeldDeviceAlerts } from "@/lib/server/held-device-alerts";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "repairs.view");
    const query = parseQuery(request, listQuerySchema);
    const notifyNew = query.notify === "1";
    const limit = query.limit ?? 20;
    const { items, nextCursor, pendingNotify } = await listHeldDeviceAlertsPage(limit, query.cursor);

    if (notifyNew && pendingNotify.length > 0) {
      await notifyHeldDeviceAlerts(pendingNotify);
    }

    return ok({
      items,
      nextCursor,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
