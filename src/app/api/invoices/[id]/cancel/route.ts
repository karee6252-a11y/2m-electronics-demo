import { FieldValue } from "@/lib/demo/fake-firestore";
import { z } from "zod";

import { db } from "@/lib/firebase/admin";
import type { Invoice } from "@/lib/types";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { removeInvoiceFromDailyStatsSafely } from "@/lib/server/daily-stats";
import { setPaymentsVoidedSafely } from "@/lib/server/payment-voids";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ reason: z.string().trim().min(3, "يرجى كتابة سبب الإلغاء.").max(300) });

/** إلغاء الفاتورة يعيد الكميات إلى المخزن ولا يحذف أي بيانات. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "invoices.cancel");
    const { id } = await params;
    const input = await parseBody(request, schema);

    const invoiceRef = col.invoices().doc(id);

    const invoice = await db().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(invoiceRef);
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الفاتورة غير موجودة.");
      const data = docToPlain<Invoice>(snapshot);
      if (data.status === "ملغاة") throw new AppError("CONFLICT", "الفاتورة ملغاة بالفعل.");

      const productItems = data.items.filter((item) => item.type !== "service" && item.productId);
      const productRefs = productItems.map((item) => col.products().doc(item.productId!));
      const productSnapshots = productRefs.length ? await transaction.getAll(...productRefs) : [];

      productSnapshots.forEach((productSnapshot, index) => {
        if (!productSnapshot.exists) return;
        const item = productItems[index];
        const before = Number(productSnapshot.get("quantity") ?? 0);
        const after = before + item.quantity;
        transaction.set(
          productRefs[index],
          { quantity: after, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
        transaction.set(col.stockMovements().doc(), {
          productId: productSnapshot.id,
          productName: item.name,
          productCode: item.code,
          type: "مرتجع",
          quantity: item.quantity,
          quantityBefore: before,
          quantityAfter: after,
          reason: `إلغاء الفاتورة ${data.number}: ${input.reason}`,
          refType: "فاتورة",
          refId: id,
          refNumber: data.number,
          byUid: user.uid,
          byName: user.name,
          at: FieldValue.serverTimestamp(),
        });
      });

      transaction.set(
        invoiceRef,
        {
          status: "ملغاة",
          cancelReason: input.reason,
          cancelledAt: FieldValue.serverTimestamp(),
          cancelledByName: user.name,
        },
        { merge: true },
      );

      if (data.customerId) {
        transaction.set(
          col.customers().doc(data.customerId),
          {
            totalSales: FieldValue.increment(-data.total),
            totalDue: FieldValue.increment(-data.remaining),
          },
          { merge: true },
        );
      }

      return data;
    });

    // الفاتورة الملغاة تخرج من مبيعات يومها وعدد فواتيره فورًا (السجل نفسه يفضل محفوظ).
    await removeInvoiceFromDailyStatsSafely(invoice);
    // دفعات الفاتورة تفضل في السجل لكن تتعلّم "ملغاة" فلا تُحتسب ولا تنتقل لأي فاتورة جديدة.
    await setPaymentsVoidedSafely(id, true, `إلغاء الفاتورة ${invoice.number}: ${input.reason}`);

    await writeAudit({
      user,
      action: "إلغاء فاتورة",
      entityType: "فاتورة",
      entityId: id,
      entityLabel: invoice.number,
      before: { status: invoice.status },
      after: { status: "ملغاة", reason: input.reason },
      ip: clientIp(request),
    });

    await notify({
      kind: "إلغاء",
      title: "تم إلغاء فاتورة",
      body: `قام ${user.name} بإلغاء الفاتورة رقم ${invoice.number}. السبب: ${input.reason}`,
      link: `/sales/${id}`,
      targetRole: "admin",
      actorUid: user.uid,
      actorName: user.name,
    });

    return ok({ cancelled: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
