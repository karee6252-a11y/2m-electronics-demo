import type { StockMovement } from "@/lib/types";
import { listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";
import { paginate } from "@/lib/server/query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "stock.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.stockMovements();
    if (query.productId) base = base.where("productId", "==", query.productId);
    if (query.status) base = base.where("type", "==", query.status);
    base = base.orderBy("at", "desc");

    const result = await paginate<StockMovement>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.stockMovements(),
    });
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
