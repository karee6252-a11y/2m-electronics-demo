import { purchaseCancelSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { cancelPurchase } from "@/lib/server/purchases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** إلغاء فاتورة المشتريات يعكس الكميات ورصيد المورد مرة واحدة، ولا يحذف الفاتورة من السجل. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "purchases.cancel");
    const { id } = await params;
    const input = await parseBody(request, purchaseCancelSchema);

    const purchase = await cancelPurchase(id, input.reason, user);

    await writeAudit({
      user,
      action: "إلغاء فاتورة مشتريات",
      entityType: "مشتريات",
      entityId: id,
      entityLabel: purchase.number,
      before: { status: purchase.status, total: purchase.total, paid: purchase.paid },
      after: { status: "ملغاة", reason: input.reason },
      ip: clientIp(request),
    });

    return ok({ cancelled: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
