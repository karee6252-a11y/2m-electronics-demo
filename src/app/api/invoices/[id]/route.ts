import type { Invoice, Payment } from "@/lib/types";
import { requirePermission } from "@/lib/server/auth";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, handleRouteError, ok } from "@/lib/server/http";
import { sanitizeInvoice } from "@/lib/server/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "invoices.view");
    const { id } = await params;

    const snapshot = await col.invoices().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "الفاتورة غير موجودة.");

    const payments = await col.payments().where("refId", "==", id).orderBy("at", "desc").limit(40).get();

    return ok({
      invoice: sanitizeInvoice(docToPlain<Invoice>(snapshot), user),
      payments: payments.docs.map((doc) => docToPlain<Payment>(doc)),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
