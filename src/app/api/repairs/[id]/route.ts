import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Payment, Repair, RepairTimelineEntry } from "@/lib/types";
import { repairUpdateSchema } from "@/lib/validation";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { reconcileDepositAndPaid, remainingAfter } from "@/lib/payment-math";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms } from "@/lib/server/search-index";
import { applyLiveCustomerFields, syncCustomerRelatedRecords } from "@/lib/server/sync-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission(request, "repairs.view");
    const { id } = await params;
    const snapshot = await col.repairs().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");

    const [timeline, payments] = await Promise.all([
      col.repairTimeline(id).orderBy("at", "asc").limit(60).get(),
      col.payments().where("refId", "==", id).orderBy("at", "desc").limit(40).get(),
    ]);

    const [repair] = await applyLiveCustomerFields([docToPlain<Repair>(snapshot)]);
    return ok({
      repair,
      timeline: timeline.docs.map((doc) => docToPlain<RepairTimelineEntry>(doc)),
      payments: payments.docs.map((doc) => docToPlain<Payment>(doc)),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "repairs.updateDetails");
    const { id } = await params;
    const input = await parseBody(request, repairUpdateSchema);

    const ref = col.repairs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");

    const current = docToPlain<Repair>(snapshot);
    const customerName = input.customerName ?? current.customerName;
    const customerPhone = input.customerPhone ?? current.customerPhone;
    const device = {
      ...current.device,
      deviceType: input.deviceType ?? current.device?.deviceType,
      brand: input.brand ?? current.device?.brand,
      model: input.model ?? current.device?.model,
      serial: input.serial ?? current.device?.serial,
      imei: input.imei ?? current.device?.imei,
      color: input.color ?? current.device?.color,
    };

    const estimatedCost = input.estimatedCost ?? current.estimatedCost ?? 0;
    const finalCost = input.finalCost ?? current.finalCost ?? estimatedCost;
    const discount = input.discount ?? current.discount ?? 0;
    // العربون جزء من المدفوع: تعديل العربون يحرّك المدفوع بنفس الفرق
    // حتى لا يبقى العربون ظاهرًا كمبلغ متبقٍّ بعد سداد الباقي.
    const { deposit, paid, paidDelta } = reconcileDepositAndPaid(current, {
      deposit: input.deposit,
      paid: input.paid,
    });
    if (discount > finalCost) {
      throw new AppError("VALIDATION", "الخصم أكبر من قيمة الصيانة.");
    }
    const remaining = remainingAfter(finalCost, discount, paid);
    const previousRemaining = remainingAfter(
      current.finalCost ?? current.estimatedCost ?? 0,
      current.discount ?? 0,
      Math.max(current.paid ?? 0, current.deposit ?? 0),
    );

    await ref.set(
      pruneUndefined({
        customerName,
        customerPhone,
        device,
        faultDescription: input.faultDescription,
        serviceName: input.serviceName,
        technicianNotes: input.technicianNotes,
        customerNotes: input.customerNotes,
        conditionOnReceive: input.conditionOnReceive,
        accessories: input.accessories,
        hasCharger: input.hasCharger,
        hasCable: input.hasCable,
        hasBox: input.hasBox,
        estimatedCost,
        finalCost,
        discount,
        deposit,
        paid,
        remaining,
        expectedDeliveryAt:
          input.expectedDeliveryAt === undefined
            ? undefined
            : input.expectedDeliveryAt
              ? new Date(input.expectedDeliveryAt)
              : FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
        searchTerms: buildSearchTerms([
          current.number,
          current.barcode,
          customerName,
          customerPhone,
          device.deviceType,
          device.brand,
          device.model,
          device.serial,
          device.imei,
        ]),
      }),
      { merge: true },
    );

    if (current.deviceId && (input.deviceType || input.brand || input.model || input.serial || input.imei || input.color)) {
      await col
        .devices()
        .doc(current.deviceId)
        .set(
          pruneUndefined({
            deviceType: device.deviceType,
            brand: device.brand,
            model: device.model,
            serial: device.serial,
            imei: device.imei,
            color: device.color,
            accessories: input.accessories,
            hasCharger: input.hasCharger,
            hasCable: input.hasCable,
            hasBox: input.hasBox,
            updatedAt: FieldValue.serverTimestamp(),
          }),
          { merge: true },
        );
    }

    // كل تغيير في المدفوع يُسجَّل كحركة في سجل المدفوعات (لا نحذف أي دفعة سابقة).
    if (paidDelta !== 0) {
      const depositChanged = deposit !== (current.deposit ?? 0);
      await col.payments().add(
        pruneUndefined({
          refType: "صيانة",
          refId: id,
          refNumber: current.number,
          customerId: current.customerId,
          customerName,
          amount: paidDelta,
          method: current.paymentMethod ?? "نقدي",
          kind: paidDelta < 0 ? "تصحيح" : depositChanged ? "عربون" : "دفعة",
          notes:
            paidDelta < 0
              ? "تصحيح: تخفيض المدفوع عند تعديل عملية الصيانة"
              : depositChanged
                ? "عربون مسجّل عند تعديل عملية الصيانة"
                : "دفعة مسجّلة عند تعديل عملية الصيانة",
          byUid: user.uid,
          byName: user.name,
          at: FieldValue.serverTimestamp(),
        }),
      );
    }

    if (current.customerId && remaining !== previousRemaining) {
      await col.customers().doc(current.customerId).set(
        {
          totalDue: FieldValue.increment(remaining - previousRemaining),
          lastActivityAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }

    if (
      current.customerId &&
      (input.customerName || input.customerPhone) &&
      (customerName !== current.customerName || customerPhone !== current.customerPhone)
    ) {
      await col
        .customers()
        .doc(current.customerId)
        .set(
          pruneUndefined({
            name: customerName,
            phone: customerPhone,
            updatedAt: FieldValue.serverTimestamp(),
          }),
          { merge: true },
        );
      await syncCustomerRelatedRecords(current.customerId, { name: customerName, phone: customerPhone });
    }

    const next = {
      ...current,
      customerName,
      customerPhone,
      device,
      faultDescription: input.faultDescription ?? current.faultDescription,
      serviceName: input.serviceName ?? current.serviceName,
      technicianNotes: input.technicianNotes ?? current.technicianNotes,
      customerNotes: input.customerNotes ?? current.customerNotes,
      conditionOnReceive: input.conditionOnReceive ?? current.conditionOnReceive,
      accessories: input.accessories ?? current.accessories,
      hasCharger: input.hasCharger ?? current.hasCharger,
      hasCable: input.hasCable ?? current.hasCable,
      hasBox: input.hasBox ?? current.hasBox,
      estimatedCost,
      finalCost,
      discount,
      deposit,
      paid,
      remaining,
    };

    const changes = diffFields(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      [
        "customerName",
        "customerPhone",
        "faultDescription",
        "serviceName",
        "technicianNotes",
        "customerNotes",
        "conditionOnReceive",
        "accessories",
        "hasCharger",
        "hasCable",
        "hasBox",
        "estimatedCost",
        "finalCost",
        "discount",
        "deposit",
        "paid",
        "remaining",
      ],
    );

    await writeAudit({
      user,
      action: "تعديل عملية صيانة",
      entityType: "صيانة",
      entityId: id,
      entityLabel: current.number,
      before: changes.before,
      after: { ...changes.after, device: current.device !== device ? device : undefined },
      ip: clientIp(request),
    });

    if (user.role !== "admin" && Object.keys(changes.after).length > 0) {
      await notify({
        kind: "تعديل",
        title: "تم تعديل عملية صيانة",
        body: `قام ${user.name} بتعديل عملية الصيانة ${current.number}.`,
        link: `/repairs/${id}`,
        targetRole: "admin",
        actorUid: user.uid,
        actorName: user.name,
      });
    }

    const updated = await ref.get();
    const [repair] = await applyLiveCustomerFields([docToPlain<Repair>(updated)]);
    return ok(repair);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const user = await requireUser(request);
    if (user.role !== "admin") throw new AppError("FORBIDDEN");
    const { id } = await params;

    const ref = col.repairs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");

    await ref.set({ archived: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    await writeAudit({
      user,
      action: "أرشفة عملية صيانة",
      entityType: "صيانة",
      entityId: id,
      entityLabel: String(snapshot.get("number") ?? ""),
      after: { archived: true },
      ip: clientIp(request),
    });

    return ok({ archived: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
