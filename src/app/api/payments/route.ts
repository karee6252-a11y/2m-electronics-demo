import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import type { Payment } from "@/lib/types";
import { listQuerySchema, paymentSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { bumpDailyStatsSafely } from "@/lib/server/daily-stats";
import { AppError, clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { dateRange, paginate } from "@/lib/server/query";
import { pruneUndefined } from "@/lib/server/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "payments.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.payments();
    if (query.customerId) base = base.where("customerId", "==", query.customerId);
    if (query.from || query.to) {
      const { start, end } = dateRange(query.from, query.to);
      base = base.where("at", ">=", start).where("at", "<=", end);
    }
    base = base.orderBy("at", "desc");

    const result = await paginate<Payment>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.payments(),
    });
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

/** تسجيل دفعة على فاتورة أو عملية صيانة داخل معاملة لضمان دقة الأرصدة. */
export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "payments.create");
    const input = await parseBody(request, paymentSchema);

    const targetRef =
      input.refType === "فاتورة" ? col.invoices().doc(input.refId) : col.repairs().doc(input.refId);

    const outcome = await db().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(targetRef);
      if (!snapshot.exists) {
        throw new AppError("NOT_FOUND", input.refType === "فاتورة" ? "الفاتورة غير موجودة." : "عملية الصيانة غير موجودة.");
      }
      if (input.refType === "فاتورة" && snapshot.get("status") === "ملغاة") {
        throw new AppError("VALIDATION", "لا يمكن تسجيل دفعة على فاتورة ملغاة.");
      }
      if (input.refType === "صيانة" && snapshot.get("status") === "ملغي") {
        throw new AppError("VALIDATION", "لا يمكن تسجيل دفعة على عملية صيانة ملغاة.");
      }

      const paid = Number(snapshot.get("paid") ?? 0);
      const total =
        input.refType === "فاتورة"
          ? Number(snapshot.get("total") ?? 0)
          : Number(snapshot.get("finalCost") ?? snapshot.get("estimatedCost") ?? 0) - Number(snapshot.get("discount") ?? 0);

      const due = Math.max(0, total - paid);
      if (due <= 0 && !input.confirmOverpay) {
        throw new AppError("CONFLICT", "لا يوجد مبلغ مستحق على هذه العملية.");
      }
      if (input.amount > due && !input.confirmOverpay) {
        throw new AppError("CONFLICT", `المبلغ المدفوع أكبر من المستحق (${due}). يرجى التأكيد للمتابعة.`);
      }

      const newPaid = paid + input.amount;
      const newRemaining = Math.max(0, total - newPaid);
      const customerId = snapshot.get("customerId") as string | undefined;
      const customerName = String(snapshot.get("customerName") ?? "");
      const refNumber = String(snapshot.get("number") ?? "");

      transaction.set(
        targetRef,
        { paid: newPaid, remaining: newRemaining, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );

      transaction.set(
        col.payments().doc(),
        pruneUndefined({
          refType: input.refType,
          refId: input.refId,
          refNumber,
          customerId,
          customerName,
          amount: input.amount,
          method: input.method,
          notes: input.notes,
          byUid: user.uid,
          byName: user.name,
          at: FieldValue.serverTimestamp(),
        }),
      );

      if (customerId) {
        transaction.set(
          col.customers().doc(customerId),
          {
            totalDue: FieldValue.increment(newRemaining - Math.max(0, total - paid)),
            lastActivityAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      const status = String(snapshot.get("status") ?? "");
      return {
        refNumber,
        customerName,
        newRemaining,
        deliveredRepair: input.refType === "صيانة" && (status === "تم التسليم" || status === "تم التسليم للعميل"),
      };
    });

    // دفعة بعد تسليم الجهاز تُضاف لإيراد الصيانة (اللي اتحسب عند التسليم من المدفوع وقتها).
    if (outcome.deliveredRepair) {
      await bumpDailyStatsSafely({ repairsRevenue: input.amount });
    }

    await writeAudit({
      user,
      action: "تسجيل دفعة",
      entityType: input.refType,
      entityId: input.refId,
      entityLabel: outcome.refNumber,
      after: { amount: input.amount, method: input.method, remaining: outcome.newRemaining },
      ip: clientIp(request),
    });

    await notify({
      kind: "دفعة",
      title: "تم تسجيل دفعة",
      body: `قام ${user.name} بتسجيل دفعة بقيمة ${input.amount} على ${input.refType} رقم ${outcome.refNumber}.`,
      link: input.refType === "فاتورة" ? `/sales/${input.refId}` : `/repairs/${input.refId}`,
      actorUid: user.uid,
      actorName: user.name,
    });

    return created({ remaining: outcome.newRemaining });
  } catch (error) {
    return handleRouteError(error);
  }
}
