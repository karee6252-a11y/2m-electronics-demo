import { requirePermission } from "@/lib/server/auth";
import { handleRouteError, ok } from "@/lib/server/http";
import { ensureInventorySummary } from "@/lib/server/inventory-summary";
import { withReadEstimate } from "@/lib/server/observability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ملخص المخزون من مستند إحصاء إضافي — بدون مسح كل المنتجات في كل طلب. */
export async function GET(request: Request) {
  return withReadEstimate("/api/stock/summary", 2, async () => {
    try {
      await requirePermission(request, "stock.view");
      const summary = await ensureInventorySummary();
      return ok({
        productsCount: summary.productsCount,
        totalQuantity: summary.totalQuantity,
        wholesaleValue: summary.wholesaleValue,
        costValue: summary.costValue,
        saleValue: summary.saleValue,
        lowStockCount: summary.lowStockCount,
        outOfStockCount: summary.outOfStockCount,
        initialized: summary.initialized,
        approximate: summary.approximate,
        source: summary.source,
      });
    } catch (error) {
      return handleRouteError(error);
    }
  });
}
