import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import {
  PURGE_KIND_LABEL,
  type PurgeKind,
  type PurgePreview,
  type PurgeResult,
} from "@/lib/purge";
import type { Invoice, Payment, Repair, SessionUser } from "@/lib/types";

import { writeAudit } from "./audit";
import { col, docToPlain } from "./collections";
import { removeInvoiceFromDailyStatsSafely } from "./daily-stats";
import { AppError } from "./http";

const CHUNK = 400;

interface PurgeOptions {
  skipCustomerCounters?: boolean;
  ip?: string;
}

async function listAll(query: FirebaseFirestore.Query): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let page = query.limit(CHUNK);
    if (cursor) page = page.startAfter(cursor);
    const snapshot = await page.get();
    docs.push(...snapshot.docs);
    if (snapshot.size < CHUNK) break;
    cursor = snapshot.docs[snapshot.docs.length - 1];
  }
  return docs;
}

async function deleteSnapshots(docs: FirebaseFirestore.QueryDocumentSnapshot[]): Promise<number> {
  for (let i = 0; i < docs.length; i += CHUNK) {
    const batch = db().batch();
    for (const doc of docs.slice(i, i + CHUNK)) batch.delete(doc.ref);
    await batch.commit();
  }
  return docs.length;
}

async function deleteByField(
  collection: FirebaseFirestore.CollectionReference,
  field: string,
  value: string,
  orderBy?: string,
): Promise<number> {
  if (orderBy) {
    return deleteSnapshots(await listAll(collection.where(field, "==", value).orderBy(orderBy, "desc")));
  }
  const snapshot = await collection.where(field, "==", value).limit(CHUNK).get();
  return deleteSnapshots(snapshot.docs);
}

async function restoreInvoiceStock(invoice: Invoice): Promise<void> {
  if (invoice.status === "ملغاة") return;
  if (!invoice.items?.length) return;
  const productItems = invoice.items.filter((item) => item.type !== "service" && item.productId);
  if (!productItems.length) return;

  await db().runTransaction(async (transaction) => {
    const refs = productItems.map((item) => col.products().doc(item.productId!));
    const snapshots = await transaction.getAll(...refs);
    snapshots.forEach((snapshot, index) => {
      if (!snapshot.exists) return;
      const item = productItems[index];
      const before = Number(snapshot.get("quantity") ?? 0);
      transaction.set(
        refs[index],
        { quantity: before + item.quantity, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
    });
  });
}

async function cleanupRef(refId: string): Promise<void> {
  await Promise.all([
    deleteByField(col.payments(), "refId", refId, "at"),
    deleteByField(col.stockMovements(), "refId", refId),
    deleteByField(col.printJobs(), "refId", refId),
  ]);
}

async function adjustCustomer(
  customerId: string | undefined,
  payload: Record<string, unknown>,
  skip?: boolean,
): Promise<void> {
  if (skip || !customerId) return;
  await col.customers().doc(customerId).set({ ...payload, lastActivityAt: FieldValue.serverTimestamp() }, { merge: true });
}

function invoiceTotalDueDelta(invoice: Invoice): number {
  if (invoice.status === "ملغاة") return 0;
  return -(invoice.remaining ?? 0);
}

function invoiceSalesDelta(invoice: Invoice): number {
  if (invoice.status === "ملغاة") return 0;
  return -(invoice.total ?? 0);
}

export async function previewPurge(kind: PurgeKind, id: string): Promise<PurgePreview> {
  switch (kind) {
    case "customer": {
      const snapshot = await col.customers().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");
      const [invoices, repairs, devices, payments] = await Promise.all([
        listAll(col.invoices().where("customerId", "==", id).orderBy("createdAt", "desc")),
        listAll(col.repairs().where("customerId", "==", id).orderBy("receivedAt", "desc")),
        listAll(col.devices().where("customerId", "==", id).orderBy("createdAt", "desc")),
        listAll(col.payments().where("customerId", "==", id).orderBy("at", "desc")),
      ]);
      const label = String(snapshot.get("name") ?? "");
      return {
        kind,
        id,
        label,
        summary: `سيتم حذف العميل "${label}" نهائيًا مع كل فواتيره وصياناته وأجهزته ومدفوعاته. كميات الفواتير غير الملغاة تُعاد إلى المخزن.`,
        counts: {
          فواتير: invoices.length,
          صيانة: repairs.length,
          أجهزة: devices.length,
          مدفوعات: payments.length,
        },
      };
    }
    case "invoice": {
      const snapshot = await col.invoices().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الفاتورة غير موجودة.");
      const invoice = docToPlain<Invoice>(snapshot);
      const payments = await listAll(col.payments().where("refId", "==", id).orderBy("at", "desc"));
      const restore = invoice.status !== "ملغاة";
      return {
        kind,
        id,
        label: invoice.number,
        summary: restore
          ? `سيتم حذف الفاتورة ${invoice.number} نهائيًا وإرجاع كمياتها إلى المخزن وحذف مدفوعاتها.`
          : `سيتم حذف الفاتورة الملغاة ${invoice.number} نهائيًا مع مدفوعاتها دون تعديل المخزن مرة أخرى.`,
        counts: { مدفوعات: payments.length, أصناف: invoice.items?.length ?? 0 },
      };
    }
    case "repair": {
      const snapshot = await col.repairs().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");
      const repair = docToPlain<Repair>(snapshot);
      const [payments, timeline] = await Promise.all([
        listAll(col.payments().where("refId", "==", id).orderBy("at", "desc")),
        col.repairTimeline(id).limit(CHUNK).get().then((snapshot) => snapshot.docs),
      ]);
      return {
        kind,
        id,
        label: repair.number,
        summary: `سيتم حذف عملية الصيانة ${repair.number} نهائيًا مع مدفوعاتها وسجل حالاتها.`,
        counts: { مدفوعات: payments.length, سجل: timeline.length },
      };
    }
    case "payment": {
      const snapshot = await col.payments().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الدفعة غير موجودة.");
      const payment = docToPlain<Payment>(snapshot);
      return {
        kind,
        id,
        label: `${payment.amount} — ${payment.refNumber}`,
        summary: `سيتم حذف الدفعة على ${payment.refType} رقم ${payment.refNumber} وتحديث المبلغ المتبقي.`,
        counts: { مبلغ: payment.amount },
      };
    }
    case "expense": {
      const snapshot = await col.expenses().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "المصروف غير موجود.");
      const title = String(snapshot.get("title") ?? "");
      return {
        kind,
        id,
        label: title,
        summary: `سيتم حذف المصروف "${title}" نهائيًا.`,
        counts: { مبلغ: Number(snapshot.get("amount") ?? 0) },
      };
    }
    case "device": {
      const snapshot = await col.devices().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الجهاز غير موجود.");
      const repairs = await listAll(col.repairs().where("deviceId", "==", id).orderBy("receivedAt", "desc"));
      const label = `${snapshot.get("code") ?? ""} — ${snapshot.get("deviceType") ?? ""}`;
      return {
        kind,
        id,
        label,
        summary: `سيتم حذف الجهاز ${label} نهائيًا مع عمليات الصيانة المرتبطة به.`,
        counts: { صيانة: repairs.length },
      };
    }
    case "product": {
      const snapshot = await col.products().doc(id).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "المنتج غير موجود.");
      const movements = await listAll(col.stockMovements().where("productId", "==", id).orderBy("at", "desc"));
      const label = String(snapshot.get("name") ?? "");
      return {
        kind,
        id,
        label,
        summary: `سيتم حذف المنتج "${label}" وحركات مخزنه. الفواتير القديمة تحتفظ باسم الصنف كما طُبع.`,
        counts: { حركات: movements.length, كمية: Number(snapshot.get("quantity") ?? 0) },
      };
    }
    default:
      throw new AppError("VALIDATION", "نوع العنصر غير صحيح.");
  }
}

async function purgeInvoice(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.invoices().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "الفاتورة غير موجودة.");
  const invoice = docToPlain<Invoice>(snapshot);

  await restoreInvoiceStock(invoice);
  await cleanupRef(id);
  await adjustCustomer(
    invoice.customerId,
    {
      invoicesCount: FieldValue.increment(-1),
      totalSales: FieldValue.increment(invoiceSalesDelta(invoice)),
      totalDue: FieldValue.increment(invoiceTotalDueDelta(invoice)),
    },
    options.skipCustomerCounters,
  );
  await snapshot.ref.delete();
  // الفاتورة الملغاة اتشالت من إحصاء يومها وقت الإلغاء؛ غير الملغاة نشيلها دلوقتي.
  if (invoice.status !== "ملغاة") {
    await removeInvoiceFromDailyStatsSafely(invoice);
  }

  await writeAudit({
    user,
    action: "حذف فاتورة نهائي",
    entityType: "فاتورة",
    entityId: id,
    entityLabel: invoice.number,
    before: { number: invoice.number, total: invoice.total, status: invoice.status, customerName: invoice.customerName },
    ip: options.ip,
  });

  return invoice.number;
}

async function purgeRepair(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.repairs().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");
  const repair = docToPlain<Repair>(snapshot);

  const timeline = await col.repairTimeline(id).limit(CHUNK).get();
  await deleteSnapshots(timeline.docs);
  await cleanupRef(id);
  await adjustCustomer(
    repair.customerId,
    {
      repairsCount: FieldValue.increment(-1),
      totalDue: FieldValue.increment(-(repair.remaining ?? 0)),
    },
    options.skipCustomerCounters,
  );
  await snapshot.ref.delete();

  await writeAudit({
    user,
    action: "حذف عملية صيانة نهائي",
    entityType: "صيانة",
    entityId: id,
    entityLabel: repair.number,
    before: { number: repair.number, status: repair.status, customerName: repair.customerName },
    ip: options.ip,
  });

  return repair.number;
}

async function purgePayment(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.payments().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "الدفعة غير موجودة.");
  const payment = docToPlain<Payment>(snapshot);

  const targetRef =
    payment.refType === "فاتورة" ? col.invoices().doc(payment.refId) : col.repairs().doc(payment.refId);

  await db().runTransaction(async (transaction) => {
    const target = await transaction.get(targetRef);
    if (target.exists) {
      const paid = Number(target.get("paid") ?? 0);
      const total =
        payment.refType === "فاتورة"
          ? Number(target.get("total") ?? 0)
          : Number(target.get("finalCost") ?? target.get("estimatedCost") ?? 0) - Number(target.get("discount") ?? 0);
      const oldRemaining = Number(target.get("remaining") ?? Math.max(0, total - paid));
      const newPaid = Math.max(0, paid - payment.amount);
      const newRemaining = Math.max(0, total - newPaid);
      transaction.set(
        targetRef,
        { paid: newPaid, remaining: newRemaining, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );

      const customerId = (target.get("customerId") as string | undefined) ?? payment.customerId;
      if (!options.skipCustomerCounters && customerId) {
        transaction.set(
          col.customers().doc(customerId),
          {
            totalDue: FieldValue.increment(newRemaining - oldRemaining),
            lastActivityAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
    }
    transaction.delete(snapshot.ref);
  });

  await writeAudit({
    user,
    action: "حذف دفعة نهائي",
    entityType: "دفعة",
    entityId: id,
    entityLabel: payment.refNumber,
    before: { amount: payment.amount, refType: payment.refType, refNumber: payment.refNumber },
    ip: options.ip,
  });

  return payment.refNumber;
}

async function purgeExpense(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.expenses().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "المصروف غير موجود.");
  const title = String(snapshot.get("title") ?? "");
  const amount = Number(snapshot.get("amount") ?? 0);
  await snapshot.ref.delete();
  await writeAudit({
    user,
    action: "حذف مصروف نهائي",
    entityType: "مصروف",
    entityId: id,
    entityLabel: title,
    before: { title, amount },
    ip: options.ip,
  });
  return title;
}

async function purgeDevice(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.devices().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "الجهاز غير موجود.");
  const code = String(snapshot.get("code") ?? "");
  const customerId = snapshot.get("customerId") as string | undefined;
  const repairs = await listAll(col.repairs().where("deviceId", "==", id).orderBy("receivedAt", "desc"));
  for (const repair of repairs) {
    await purgeRepair(repair.id, user, options);
  }
  await adjustCustomer(customerId, { devicesCount: FieldValue.increment(-1) }, options.skipCustomerCounters);
  await snapshot.ref.delete();
  await writeAudit({
    user,
    action: "حذف جهاز نهائي",
    entityType: "جهاز",
    entityId: id,
    entityLabel: code,
    before: { code, customerName: snapshot.get("customerName"), repairs: repairs.length },
    ip: options.ip,
  });
  return code;
}

async function purgeProduct(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.products().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "المنتج غير موجود.");
  const name = String(snapshot.get("name") ?? "");
  const supplierId = snapshot.get("supplierId") as string | undefined;
  await deleteByField(col.stockMovements(), "productId", id, "at");
  if (supplierId) {
    await col.suppliers().doc(supplierId).set({ productsCount: FieldValue.increment(-1) }, { merge: true });
  }
  await snapshot.ref.delete();
  await writeAudit({
    user,
    action: "حذف منتج نهائي",
    entityType: "منتج",
    entityId: id,
    entityLabel: name,
    before: { name, code: snapshot.get("code"), quantity: snapshot.get("quantity") },
    ip: options.ip,
  });
  return name;
}

async function purgeCustomer(id: string, user: SessionUser, options: PurgeOptions = {}): Promise<string> {
  const snapshot = await col.customers().doc(id).get();
  if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");
  const name = String(snapshot.get("name") ?? "");
  const skip: PurgeOptions = { ...options, skipCustomerCounters: true };

  const [invoices, repairs, devices, payments] = await Promise.all([
    listAll(col.invoices().where("customerId", "==", id).orderBy("createdAt", "desc")),
    listAll(col.repairs().where("customerId", "==", id).orderBy("receivedAt", "desc")),
    listAll(col.devices().where("customerId", "==", id).orderBy("createdAt", "desc")),
    listAll(col.payments().where("customerId", "==", id).orderBy("at", "desc")),
  ]);

  for (const invoice of invoices) {
    await purgeInvoice(invoice.id, user, skip);
  }
  for (const repair of repairs) {
    const still = await col.repairs().doc(repair.id).get();
    if (still.exists) await purgeRepair(repair.id, user, skip);
  }
  for (const device of devices) {
    const still = await col.devices().doc(device.id).get();
    if (still.exists) {
      await still.ref.delete();
    }
  }
  for (const payment of payments) {
    const still = await col.payments().doc(payment.id).get();
    if (still.exists) await still.ref.delete();
  }

  await snapshot.ref.delete();
  await writeAudit({
    user,
    action: "حذف عميل نهائي",
    entityType: "عميل",
    entityId: id,
    entityLabel: name,
    before: {
      name,
      phone: snapshot.get("phone"),
      invoices: invoices.length,
      repairs: repairs.length,
      devices: devices.length,
      payments: payments.length,
    },
    ip: options.ip,
  });
  return name;
}

export async function runPurge(
  kind: PurgeKind,
  id: string,
  user: SessionUser,
  ip?: string,
): Promise<PurgeResult> {
  const options: PurgeOptions = { ip };
  let label: string;
  switch (kind) {
    case "customer":
      label = await purgeCustomer(id, user, options);
      break;
    case "invoice":
      label = await purgeInvoice(id, user, options);
      break;
    case "repair":
      label = await purgeRepair(id, user, options);
      break;
    case "payment":
      label = await purgePayment(id, user, options);
      break;
    case "expense":
      label = await purgeExpense(id, user, options);
      break;
    case "device":
      label = await purgeDevice(id, user, options);
      break;
    case "product":
      label = await purgeProduct(id, user, options);
      break;
    default:
      throw new AppError("VALIDATION", "نوع العنصر غير صحيح.");
  }

  return { deleted: true, kind, id, label };
}

export function kindLabel(kind: PurgeKind): string {
  return PURGE_KIND_LABEL[kind];
}
