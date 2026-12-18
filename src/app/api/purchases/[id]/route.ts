import type { PurchaseInvoice } from "@/lib/types";
import { requirePermission } from "@/lib/server/auth";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission(request, "purchases.view");
    const { id } = await params;
    const snapshot = await col.purchases().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "فاتورة المشتريات غير موجودة.");
    return ok(docToPlain<PurchaseInvoice>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}
