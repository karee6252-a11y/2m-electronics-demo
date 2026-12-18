import { requirePermission } from "@/lib/server/auth";
import { getHeldAlertsSummary } from "@/lib/server/held-alerts-summary";
import { handleRouteError, ok } from "@/lib/server/http";
import { withReadEstimate } from "@/lib/server/observability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withReadEstimate("/api/repairs/held-alerts/summary", 1, async () => {
    try {
      await requirePermission(request, "repairs.view");
      const summary = await getHeldAlertsSummary();
      return ok({
        count: summary.initialized ? summary.count : null,
        overdueCount: summary.initialized ? summary.overdueCount : null,
        hasAlerts: summary.initialized ? summary.hasAlerts : null,
        initialized: summary.initialized,
        source: summary.source,
      });
    } catch (error) {
      return handleRouteError(error);
    }
  });
}
