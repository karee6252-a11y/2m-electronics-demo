import { FieldValue } from "@/lib/demo/fake-firestore";

import { isHeldCompletedRepair, isRepairCompletedWaiting, isRepairDelivered, type Repair } from "@/lib/types";
import { repairDeliverSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { bumpDailyStatsSafely } from "@/lib/server/daily-stats";
import { applyHeldAlertsChangeSafely } from "@/lib/server/held-alerts-summary";
import { notify } from "@/lib/server/notifications";
import { buildDeliveryReceiptDocument } from "@/lib/server/print-documents";
import { appUrl, enqueuePrintJobSafely } from "@/lib/server/print-queue";
import { pruneUndefined } from "@/lib/server/sanitize";
import { getInvoiceSettings, getShopSettings } from "@/lib/server/settings";
import { applyLiveCustomerFields } from "@/lib/server/sync-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DELIVERABLE_STATUSES = new Set(["تم الإصلاح", "جاهز للاستلام", "لم يتم الإصلاح"]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "repairs.deliver");
    const { id } = await params;
    const input = await parseBody(request, repairDeliverSchema);

    const ref = col.repairs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");

    const current = docToPlain<Repair>(snapshot);

    if (isRepairDelivered(current.status)) {
      throw new AppError("CONFLICT", "تم تسليم هذا الجهاز بالفعل.");
    }
    if (current.status === "ملغي") {
      throw new AppError("VALIDATION", "لا يمكن تسليم عملية ملغاة.");
    }
    if (!DELIVERABLE_STATUSES.has(current.status)) {
      throw new AppError("VALIDATION", "لا يمكن تسليم الجهاز قبل الانتهاء من الصيانة أو تحديد أنه لم يتم إصلاحه.");
    }

    const finalCost = input.finalCost;
    const discount = input.discount ?? 0;
    if (discount > finalCost) throw new AppError("VALIDATION", "الخصم أكبر من قيمة الصيانة.");

    const netTotal = finalCost - discount;
    const previouslyPaid = current.paid ?? 0;
    const amountPaid = input.amountPaid ?? 0;
    const totalPaid = previouslyPaid + amountPaid;
    const due = netTotal - previouslyPaid;

    if (amountPaid > due && !input.confirmOverpay) {
      throw new AppError(
        "CONFLICT",
        "المبلغ المدفوع أكبر من المبلغ المستحق. يرجى التأكيد إذا كنت ترغب في المتابعة.",
      );
    }

    const remaining = Math.max(0, netTotal - totalPaid);
    const previousRemaining = Math.max(0, (current.finalCost ?? current.estimatedCost) - (current.discount ?? 0) - previouslyPaid);
    const now = FieldValue.serverTimestamp();

    await ref.set(
      pruneUndefined({
        status: "تم التسليم",
        finalCost,
        discount,
        paid: totalPaid,
        remaining,
        paymentMethod: input.paymentMethod,
        deliveredAt: now,
        deliveredByUid: user.uid,
        deliveredByName: user.name,
        deliveryNotes: input.notes,
        repairedAt: current.repairedAt ?? now,
        updatedAt: now,
      }),
      { merge: true },
    );

    await col.repairTimeline(id).add({
      fromStatus: current.status,
      toStatus: "تم التسليم",
      byUid: user.uid,
      byName: user.name,
      note: input.notes ?? "تم تسليم الجهاز للعميل.",
      at: now,
    });

    if (amountPaid > 0) {
      await col.payments().add(
        pruneUndefined({
          refType: "صيانة",
          refId: id,
          refNumber: current.number,
          customerId: current.customerId,
          customerName: current.customerName,
          amount: amountPaid,
          method: input.paymentMethod,
          notes: "دفعة عند تسليم الجهاز",
          byUid: user.uid,
          byName: user.name,
          at: now,
        }),
      );
    }

    if (current.customerId) {
      await col.customers().doc(current.customerId).set(
        {
          totalDue: FieldValue.increment(remaining - previousRemaining),
          lastActivityAt: now,
        },
        { merge: true },
      );
    }

    const updatedSnapshot = await ref.get();
    const [repair] = await applyLiveCustomerFields([docToPlain<Repair>(updatedSnapshot)]);

    const [shop, invoiceSettings] = await Promise.all([
      getShopSettings(),
      getInvoiceSettings(),
    ]);

    if (input.print) {
      await enqueuePrintJobSafely({
        type: "إيصال تسليم",
        target: "receipt",
        refId: repair.id,
        refNumber: repair.number,
        user,
        document: buildDeliveryReceiptDocument({ repair, shop, invoiceSettings, appUrl: appUrl() }),
      });
    }

    await writeAudit({
      user,
      action: "تسليم جهاز",
      entityType: "صيانة",
      entityId: id,
      entityLabel: current.number,
      before: { status: current.status, paid: previouslyPaid },
      after: { status: "تم التسليم", paid: totalPaid, remaining },
      ip: clientIp(request),
    });

    await notify({
      kind: "تسليم",
      title: "تم تسليم جهاز",
      body: `قام ${user.name} بتسليم الجهاز رقم ${current.number} للعميل ${current.customerName}.`,
      link: `/repairs/${id}`,
      actorUid: user.uid,
      actorName: user.name,
    });

    if (isRepairCompletedWaiting(current.status)) {
      await applyHeldAlertsChangeSafely({
        leavingWaiting: true,
        leavingOverdue: isHeldCompletedRepair(current),
      });
    }

    await bumpDailyStatsSafely({
      repairsDelivered: 1,
      // إيراد الصيانة المُسلّمة = كل المدفوع عليها (العربون + دفعة التسليم)، مش دفعة التسليم بس.
      repairsRevenue: Math.max(0, totalPaid),
    });

    return ok(repair);
  } catch (error) {
    return handleRouteError(error);
  }
}
