import type { AuditLog } from "@/lib/types";
import { listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";
import { dateRange, paginate } from "@/lib/server/query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** سجل العمليات متاح للمدير فقط. */
export async function GET(request: Request) {
  try {
    await requirePermission(request, "audit.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.auditLogs();
    if (query.status) base = base.where("entityType", "==", query.status);
    if (query.from || query.to) {
      const { start, end } = dateRange(query.from, query.to);
      base = base.where("at", ">=", start).where("at", "<=", end);
    }
    base = base.orderBy("at", "desc");

    const result = await paginate<AuditLog>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.auditLogs(),
    });
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
