import { FieldValue } from "@/lib/demo/fake-firestore";

import { isHeldCompletedRepair, isRepairCompletedWaiting, isRepairDelivered, type Repair } from "@/lib/types";
import { repairStatusSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { applyHeldAlertsChangeSafely } from "@/lib/server/held-alerts-summary";
import { notify } from "@/lib/server/notifications";
import { setPaymentsVoidedSafely } from "@/lib/server/payment-voids";
import { pruneUndefined } from "@/lib/server/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "repairs.updateStatus");
    const { id } = await params;
    const input = await parseBody(request, repairStatusSchema);

    const ref = col.repairs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");

    const current = docToPlain<Repair>(snapshot);

    if (current.status === input.status) {
      throw new AppError("VALIDATION", "الجهاز موجود بالفعل في هذه الحالة.");
    }
    // التسليم مع الدفع والطباعة يتم من شاشة تسليم الجهاز
    if (input.status === "تم التسليم") {
      throw new AppError("VALIDATION", "لإتمام التسليم يرجى استخدام شاشة تسليم الجهاز.");
    }
    if (input.status === "ملغي" && user.role !== "admin") {
      throw new AppError("FORBIDDEN", "إلغاء عملية الصيانة متاح للمدير فقط.");
    }

    const handingToCustomer = input.status === "تم التسليم للعميل";
    const revertingDelivery = isRepairDelivered(current.status) && !isRepairDelivered(input.status);
    const enteringCompleted = isRepairCompletedWaiting(input.status);
    const leavingCompleted =
      isRepairCompletedWaiting(current.status) && !enteringCompleted && !isRepairDelivered(input.status);

    await ref.set(
      pruneUndefined({
        status: input.status,
        repairedAt: enteringCompleted
          ? current.repairedAt
            ? undefined
            : FieldValue.serverTimestamp()
          : leavingCompleted
            ? FieldValue.delete()
            : undefined,
        heldAlertSentAt: leavingCompleted || handingToCustomer ? FieldValue.delete() : undefined,
        deliveredAt: handingToCustomer
          ? FieldValue.serverTimestamp()
          : revertingDelivery
            ? FieldValue.delete()
            : undefined,
        deliveredByUid: handingToCustomer ? user.uid : revertingDelivery ? FieldValue.delete() : undefined,
        deliveredByName: handingToCustomer ? user.name : revertingDelivery ? FieldValue.delete() : undefined,
        updatedAt: FieldValue.serverTimestamp(),
      }),
      { merge: true },
    );

    await col.repairTimeline(id).add(
      pruneUndefined({
        fromStatus: current.status,
        toStatus: input.status,
        byUid: user.uid,
        byName: user.name,
        note: input.note,
        at: FieldValue.serverTimestamp(),
      }),
    );

    // العربون والدفعات على عملية ملغاة يفضلوا في السجل لكن ما يتحسبوش؛ ولو رجعت العملية يرجعوا.
    if (input.status === "ملغي") {
      await setPaymentsVoidedSafely(id, true, `إلغاء عملية الصيانة ${current.number}`);
    } else if (current.status === "ملغي") {
      await setPaymentsVoidedSafely(id, false);
    }

    await writeAudit({
      user,
      action: "تغيير حالة جهاز",
      entityType: "صيانة",
      entityId: id,
      entityLabel: current.number,
      before: { status: current.status },
      after: { status: input.status },
      ip: clientIp(request),
    });

    await notify({
      kind: "صيانة",
      title: "تم تحديث حالة جهاز",
      body:
        handingToCustomer || input.status === "جاهز للاستلام"
          ? handingToCustomer
            ? `تم تسليم الجهاز رقم ${current.number} للعميل.`
            : `الجهاز رقم ${current.number} أصبح جاهزًا للاستلام.`
          : `قام ${user.name} بتغيير حالة الجهاز ${current.number} إلى "${input.status}".`,
      link: `/repairs/${id}`,
      targetRole: "الجميع",
      actorUid: user.uid,
      actorName: user.name,
    });

    const wasWaiting = isRepairCompletedWaiting(current.status);
    const nowWaiting = isRepairCompletedWaiting(input.status);
    await applyHeldAlertsChangeSafely({
      enteringWaiting: !wasWaiting && nowWaiting,
      leavingWaiting: wasWaiting && !nowWaiting,
      leavingOverdue: wasWaiting && !nowWaiting && isHeldCompletedRepair(current),
    });

    const updated = await ref.get();
    return ok(docToPlain<Repair>(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
