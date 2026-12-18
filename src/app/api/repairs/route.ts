import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import type { Repair, RepairStatus } from "@/lib/types";
import { listQuerySchema, repairCreateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { nextSequentialNumber, nextSimpleCode, readCounterInTransaction, writeCounterInTransaction } from "@/lib/server/counters";
import { bumpDailyStatsSafely } from "@/lib/server/daily-stats";
import { AppError, clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { buildDeviceLabelDocument, buildRepairReceiptDocument } from "@/lib/server/print-documents";
import { appUrl, enqueuePrintJobSafely } from "@/lib/server/print-queue";
import { paginate } from "@/lib/server/query";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms, normalizePhone, searchKey } from "@/lib/server/search-index";
import { getInvoiceSettings, getPrintingSettings, getShopSettings } from "@/lib/server/settings";
import { syncCustomerRelatedRecords } from "@/lib/server/sync-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const INITIAL_STATUS: RepairStatus = "تم الاستلام";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "repairs.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.repairs();
    const searching = Boolean(query.q && query.q.length >= 2);
    if (searching) {
      base = base.where("searchTerms", "array-contains", searchKey(query.q!));
    } else {
      if (query.status) base = base.where("status", "==", query.status);
      if (query.customerId) base = base.where("customerId", "==", query.customerId);
    }
    base = base.orderBy("receivedAt", "desc");

    const result = await paginate<Repair>(base, {
      limit: searching ? Math.max(query.limit, 40) : query.limit,
      cursor: searching ? undefined : query.cursor,
      collection: col.repairs(),
    });
    const archived = query.archived === "1";
    let items = result.items.filter((item) => Boolean(item.archived) === archived);
    if (searching) {
      if (query.status) items = items.filter((item) => item.status === query.status);
      if (query.customerId) items = items.filter((item) => item.customerId === query.customerId);
    }
    return ok({
      // الاسم/الهاتف منسوخان على الصيانة ويُحدَّثان عند تعديل العميل — بدون N+1 على القائمة.
      items: items.slice(0, query.limit),
      nextCursor: searching ? null : result.nextCursor,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "repairs.create");
    const input = await parseBody(request, repairCreateSchema);
    const [invoiceSettings, shop, printing] = await Promise.all([
      getInvoiceSettings(),
      getShopSettings(),
      getPrintingSettings(),
    ]);

    /* ------------------------- ١. العميل ------------------------- */
    let customerId = input.customer.id?.trim() || "";
    let customerName = input.customer.name ?? "";
    let customerPhone = input.customer.phone ?? "";

    if (customerId) {
      const snapshot = await col.customers().doc(customerId).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");
      const storedName = String(snapshot.get("name") ?? "");
      const storedPhone = String(snapshot.get("phone") ?? "");
      const incomingName = input.customer.name?.trim() || "";
      const incomingPhone = input.customer.phone?.trim() || "";
      customerName = incomingName || storedName;
      customerPhone = incomingPhone || storedPhone;
      if ((incomingName && incomingName !== storedName) || (incomingPhone && incomingPhone !== storedPhone)) {
        await col.customers().doc(customerId).set(
          pruneUndefined({
            name: customerName,
            phone: customerPhone,
            phoneKey: incomingPhone ? normalizePhone(incomingPhone) : undefined,
            phone2: input.customer.phone2,
            address: input.customer.address,
            updatedAt: FieldValue.serverTimestamp(),
            searchTerms: buildSearchTerms([
              customerName,
              customerPhone,
              input.customer.phone2,
              String(snapshot.get("code") ?? ""),
              String(snapshot.get("email") ?? ""),
            ]),
          }),
          { merge: true },
        );
        await syncCustomerRelatedRecords(customerId, { name: customerName, phone: customerPhone });
      }
    } else {
      if (!customerName || !customerPhone) {
        throw new AppError("VALIDATION", "يجب إدخال اسم العميل ورقم هاتفه.");
      }
      const phoneKey = normalizePhone(customerPhone);
      const existing = await col
        .customers()
        .where("phoneKey", "==", phoneKey)
        .where("archived", "==", false)
        .limit(1)
        .get();

      if (!existing.empty) {
        customerId = existing.docs[0].id;
        customerName = String(existing.docs[0].get("name") ?? customerName);
      } else {
        const code = await nextSimpleCode("customer", "ع-");
        const now = FieldValue.serverTimestamp();
        const ref = await col.customers().add(
          pruneUndefined({
            code,
            name: customerName,
            phone: customerPhone,
            phoneKey,
            phone2: input.customer.phone2,
            address: input.customer.address,
            devicesCount: 0,
            invoicesCount: 0,
            repairsCount: 0,
            totalSales: 0,
            totalDue: 0,
            archived: false,
            createdAt: now,
            updatedAt: now,
            lastActivityAt: now,
            createdByUid: user.uid,
            createdByName: user.name,
            searchTerms: buildSearchTerms([customerName, customerPhone, input.customer.phone2, code]),
          }),
        );
        customerId = ref.id;
      }
    }

    /* ------------------------- ٢. الجهاز ------------------------- */
    let deviceId = input.device.id?.trim() || "";
    let deviceData = {
      deviceType: input.device.deviceType ?? "",
      category: input.device.category,
      brand: input.device.brand,
      model: input.device.model,
      serial: input.device.serial,
      imei: input.device.imei,
      color: input.device.color,
    };
    let deviceCode = "";

    if (deviceId) {
      const snapshot = await col.devices().doc(deviceId).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الجهاز غير موجود.");
      if (snapshot.get("customerId") !== customerId) {
        throw new AppError("VALIDATION", "الجهاز المختار غير مرتبط بهذا العميل.");
      }
      deviceCode = String(snapshot.get("code") ?? "");
      deviceData = {
        deviceType: String(snapshot.get("deviceType") ?? ""),
        category: snapshot.get("category") ?? undefined,
        brand: snapshot.get("brand") ?? undefined,
        model: snapshot.get("model") ?? undefined,
        serial: snapshot.get("serial") ?? undefined,
        imei: snapshot.get("imei") ?? undefined,
        color: snapshot.get("color") ?? undefined,
      };
    } else {
      deviceCode = await nextSimpleCode("device", "ج-");
      const now = FieldValue.serverTimestamp();
      const ref = await col.devices().add(
        pruneUndefined({
          code: deviceCode,
          customerId,
          customerName,
          customerPhone,
          deviceType: input.device.deviceType,
          category: input.device.category,
          brand: input.device.brand,
          model: input.device.model,
          serial: input.device.serial,
          imei: input.device.imei,
          color: input.device.color,
          bodyCondition: input.device.bodyCondition,
          screenCondition: input.device.screenCondition,
          batteryCondition: input.device.batteryCondition,
          hasCharger: input.device.hasCharger,
          hasCable: input.device.hasCable,
          hasBox: input.device.hasBox,
          accessories: input.device.accessories,
          archived: false,
          createdAt: now,
          updatedAt: now,
          createdByUid: user.uid,
          createdByName: user.name,
          searchTerms: buildSearchTerms([
            deviceCode,
            input.device.deviceType,
            input.device.brand,
            input.device.model,
            input.device.serial,
            input.device.imei,
            customerName,
            customerPhone,
          ]),
        }),
      );
      deviceId = ref.id;
      await col.customers().doc(customerId).set({ devicesCount: FieldValue.increment(1) }, { merge: true });
    }

    /* --------------- ٣. إنشاء عملية الصيانة برقم فريد --------------- */
    const year = new Date().getFullYear();
    const repairRef = col.repairs().doc();
    const estimatedCost = input.estimatedCost ?? 0;
    const deposit = input.deposit ?? 0;
    const remaining = Math.max(0, estimatedCost - deposit);

    const number = await db().runTransaction(async (transaction) => {
      const counter = await readCounterInTransaction(transaction, {
        scope: "repair",
        year,
        startAt: invoiceSettings.repairStartNumber,
      });
      const generated = nextSequentialNumber(counter.value, {
        scope: "repair",
        year,
        prefix: invoiceSettings.repairPrefix,
      });
      const barcode = `R${year}${String(counter.value).padStart(6, "0")}`;

      transaction.set(
        repairRef,
        pruneUndefined({
          number: generated,
          barcode,
          sequence: counter.value,
          customerId,
          customerName,
          customerPhone,
          deviceId,
          deviceCode,
          device: pruneUndefined(deviceData),
          receivedAt: FieldValue.serverTimestamp(),
          receivedByUid: user.uid,
          receivedByName: user.name,
          faultDescription: input.faultDescription,
          serviceName: input.serviceName,
          conditionOnReceive: input.conditionOnReceive,
          accessories: input.device.accessories,
          hasCharger: input.device.hasCharger,
          hasCable: input.device.hasCable,
          hasBox: input.device.hasBox,
          customerNotes: input.customerNotes,
          technicianNotes: input.technicianNotes,
          estimatedCost,
          finalCost: estimatedCost,
          discount: 0,
          deposit,
          paid: deposit,
          remaining,
          paymentMethod: deposit > 0 ? input.depositMethod ?? "نقدي" : undefined,
          expectedDeliveryAt: input.expectedDeliveryAt ? new Date(input.expectedDeliveryAt) : undefined,
          status: INITIAL_STATUS,
          archived: false,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          searchTerms: buildSearchTerms([
            generated,
            barcode,
            customerName,
            customerPhone,
            deviceData.deviceType,
            deviceData.brand,
            deviceData.model,
            deviceData.serial,
            deviceData.imei,
            deviceCode,
          ]),
        }),
      );

      writeCounterInTransaction(transaction, counter.ref, counter.value);
      return generated;
    });

    /* ------------------- ٤. السجل الزمني والدفعة ------------------- */
    await col.repairTimeline(repairRef.id).add({
      fromStatus: null,
      toStatus: INITIAL_STATUS,
      byUid: user.uid,
      byName: user.name,
      note: "تم استلام الجهاز في المركز.",
      at: FieldValue.serverTimestamp(),
    });

    if (deposit > 0) {
      await col.payments().add(
        pruneUndefined({
          refType: "صيانة",
          refId: repairRef.id,
          refNumber: number,
          customerId,
          customerName,
          amount: deposit,
          method: input.depositMethod ?? "نقدي",
          notes: "عربون عند استلام الجهاز",
          byUid: user.uid,
          byName: user.name,
          at: FieldValue.serverTimestamp(),
        }),
      );
    }

    await col.customers().doc(customerId).set(
      {
        repairsCount: FieldValue.increment(1),
        totalDue: FieldValue.increment(remaining),
        lastActivityAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    /* --------------------------- ٥. الطباعة --------------------------- */
    const snapshot = await repairRef.get();
    const repair = docToPlain<Repair>(snapshot);
    const base = appUrl();

    if (input.print) {
      await enqueuePrintJobSafely({
        type: "إيصال استلام",
        target: "receipt",
        refId: repair.id,
        refNumber: repair.number,
        user,
        document: buildRepairReceiptDocument({ repair, shop, invoiceSettings, appUrl: base }),
      });
      if (printing.autoPrintLabelOnReceive) {
        await enqueuePrintJobSafely({
          type: "ملصق جهاز",
          target: "label",
          refId: repair.id,
          refNumber: repair.number,
          user,
          document: buildDeviceLabelDocument({ repair, shop, printing, appUrl: base }),
        });
      }
    }

    /* ------------------- ٦. سجل العمليات والإشعار ------------------- */
    await writeAudit({
      user,
      action: "إنشاء عملية صيانة",
      entityType: "صيانة",
      entityId: repair.id,
      entityLabel: repair.number,
      after: { number: repair.number, customerName, deviceType: deviceData.deviceType },
      ip: clientIp(request),
    });

    await notify({
      kind: "صيانة",
      title: "تم استلام جهاز",
      body: `قام ${user.name} باستلام جهاز ${deviceData.deviceType} للعميل ${customerName} برقم ${repair.number}.`,
      link: `/repairs/${repair.id}`,
      actorUid: user.uid,
      actorName: user.name,
    });

    await bumpDailyStatsSafely({ repairsReceived: 1 });

    return created(repair);
  } catch (error) {
    return handleRouteError(error);
  }
}
