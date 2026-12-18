import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";
import type { z } from "zod";

import { db } from "@/lib/firebase/admin";
import { purchaseTotals, supplierBalanceAfter } from "@/lib/purchase-math";
import type { PurchaseInvoice, PurchaseItem, SessionUser } from "@/lib/types";
import type { purchaseCreateSchema } from "@/lib/validation";

import { col, docToPlain } from "./collections";
import { nextSequentialNumber, readCounterInTransaction, writeCounterInTransaction } from "./counters";
import { AppError } from "./http";
import { replaceProductInInventorySummarySafely } from "./inventory-summary";
import { pruneUndefined } from "./sanitize";

type PurchaseInput = z.infer<typeof purchaseCreateSchema>;

interface ProductChange {
  before: InventoryFields;
  after: InventoryFields;
}

interface InventoryFields {
  quantity: number;
  wholesalePrice: number;
  costPrice: number;
  salePrice: number;
  minQuantity: number;
  archived: boolean;
}

function inventoryFields(snapshot: FirebaseFirestore.DocumentSnapshot, overrides: Partial<InventoryFields> = {}) {
  return {
    quantity: Number(snapshot.get("quantity") ?? 0),
    wholesalePrice: Number(snapshot.get("wholesalePrice") ?? 0),
    costPrice: Number(snapshot.get("costPrice") ?? 0),
    salePrice: Number(snapshot.get("salePrice") ?? 0),
    minQuantity: Number(snapshot.get("minQuantity") ?? 0),
    archived: Boolean(snapshot.get("archived")),
    ...overrides,
  };
}

async function syncInventorySummary(changes: ProductChange[]) {
  await Promise.all(changes.map((change) => replaceProductInInventorySummarySafely(change.before, change.after)));
}

/**
 * فاتورة مشتريات واحدة لمورد واحد بعدة أصناف.
 * كل التأثيرات (كميات المخزن، حركات المخزن، رصيد المورد، الترقيم) في معاملة واحدة.
 * معرّف المستند = requestId من المتصفح؛ لو اتبعت نفس الفاتورة تاني (ضغطتين/إعادة محاولة)
 * المعاملة تلاقي المستند موجود وترجّعه بدون أي تعديل إضافي على المخزن أو المورد.
 */
export async function createPurchase(
  input: PurchaseInput,
  user: SessionUser,
): Promise<{ purchase: PurchaseInvoice; duplicate: boolean }> {
  const purchaseRef = col.purchases().doc(input.requestId);
  const supplierRef = col.suppliers().doc(input.supplierId);
  const productRefs = input.items.map((item) => col.products().doc(item.productId));
  const year = new Date().getFullYear();

  const outcome = await db().runTransaction(async (transaction) => {
    /* -------------------- كل القراءات أولًا -------------------- */
    const existing = await transaction.get(purchaseRef);
    if (existing.exists) {
      if (existing.get("supplierId") !== input.supplierId) {
        throw new AppError("CONFLICT", "معرّف الطلب مستخدم لفاتورة أخرى. أعد فتح شاشة الفاتورة.");
      }
      return { duplicate: true, changes: [] as ProductChange[] };
    }
    const supplierSnapshot = await transaction.get(supplierRef);
    const productSnapshots = await transaction.getAll(...productRefs);
    const counter = await readCounterInTransaction(transaction, { scope: "purchase", year });

    /* -------------------- التحقق والحسابات -------------------- */
    if (!supplierSnapshot.exists) throw new AppError("NOT_FOUND", "المورد غير موجود.");
    if (supplierSnapshot.get("archived") === true) {
      throw new AppError("VALIDATION", "المورد مؤرشف ولا يمكن تسجيل مشتريات عليه.");
    }

    const items: PurchaseItem[] = productSnapshots.map((snapshot, index) => {
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "أحد المنتجات المختارة غير موجود.");
      if (snapshot.get("archived") === true) {
        throw new AppError("VALIDATION", `المنتج "${snapshot.get("name")}" مؤرشف ولا يمكن الشراء عليه.`);
      }
      const line = input.items[index];
      return pruneUndefined({
        productId: snapshot.id,
        code: String(snapshot.get("code") ?? ""),
        name: String(snapshot.get("name") ?? ""),
        unit: snapshot.get("unit") ? String(snapshot.get("unit")) : undefined,
        quantity: line.quantity,
        unitCost: line.unitCost,
        total: Math.round(line.quantity * line.unitCost * 100) / 100,
      });
    });

    const totals = purchaseTotals(items);
    const paid = input.paid ?? 0;
    if (paid > totals.total) {
      throw new AppError("VALIDATION", "المدفوع للمورد أكبر من إجمالي فاتورة المشتريات.");
    }
    const remaining = Math.max(0, Math.round((totals.total - paid) * 100) / 100);
    const supplierName = String(supplierSnapshot.get("name") ?? "");
    const number = nextSequentialNumber(counter.value, { scope: "purchase", year });

    /* -------------------- الكتابات -------------------- */
    transaction.set(
      purchaseRef,
      pruneUndefined({
        number,
        sequence: counter.value,
        supplierId: input.supplierId,
        supplierName,
        supplierInvoiceNumber: input.supplierInvoiceNumber,
        items,
        itemsCount: totals.itemsCount,
        totalQuantity: totals.totalQuantity,
        total: totals.total,
        paid,
        remaining,
        paymentMethod: paid > 0 ? input.paymentMethod : undefined,
        updateCostPrice: input.updateCostPrice,
        notes: input.notes,
        status: "مكتملة",
        createdByUid: user.uid,
        createdByName: user.name,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }),
    );

    const changes: ProductChange[] = [];
    productSnapshots.forEach((snapshot, index) => {
      const item = items[index];
      const before = Number(snapshot.get("quantity") ?? 0);
      const after = before + item.quantity;
      transaction.set(
        productRefs[index],
        pruneUndefined({
          quantity: after,
          costPrice: input.updateCostPrice ? item.unitCost : undefined,
          supplierId: snapshot.get("supplierId") ? undefined : input.supplierId,
          supplierName: snapshot.get("supplierId") ? undefined : supplierName,
          updatedAt: FieldValue.serverTimestamp(),
        }),
        { merge: true },
      );
      transaction.set(col.stockMovements().doc(), {
        productId: snapshot.id,
        productName: item.name,
        productCode: item.code,
        type: "إضافة للمخزون",
        quantity: item.quantity,
        quantityBefore: before,
        quantityAfter: after,
        reason: `فاتورة مشتريات ${number} — ${supplierName}`,
        refType: "مشتريات",
        refId: purchaseRef.id,
        refNumber: number,
        byUid: user.uid,
        byName: user.name,
        at: FieldValue.serverTimestamp(),
      });
      changes.push({
        before: inventoryFields(snapshot),
        after: inventoryFields(snapshot, {
          quantity: after,
          costPrice: input.updateCostPrice ? item.unitCost : Number(snapshot.get("costPrice") ?? 0),
        }),
      });
    });

    const balance = supplierBalanceAfter(
      { totalPurchases: supplierSnapshot.get("totalPurchases"), paid: supplierSnapshot.get("paid") },
      { total: totals.total, paid },
    );
    transaction.set(
      supplierRef,
      { ...balance, lastPurchaseAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    writeCounterInTransaction(transaction, counter.ref, counter.value);
    return { duplicate: false, changes };
  });

  if (!outcome.duplicate) await syncInventorySummary(outcome.changes);

  const snapshot = await purchaseRef.get();
  return { purchase: docToPlain<PurchaseInvoice>(snapshot), duplicate: outcome.duplicate };
}

/**
 * إلغاء فاتورة مشتريات: يعكس الكميات ورصيد المورد مرة واحدة فقط
 * (الحالة تتفحص داخل المعاملة، فالإلغاء المكرر يُرفض). الفاتورة نفسها تفضل في السجل.
 * سعر التكلفة اللي اتحدّث وقت الشراء لا يُرجَّع تلقائيًا.
 */
export async function cancelPurchase(
  id: string,
  reason: string,
  user: SessionUser,
): Promise<PurchaseInvoice> {
  const purchaseRef = col.purchases().doc(id);

  const outcome = await db().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(purchaseRef);
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "فاتورة المشتريات غير موجودة.");
    const purchase = docToPlain<PurchaseInvoice>(snapshot);
    if (purchase.status === "ملغاة") throw new AppError("CONFLICT", "فاتورة المشتريات ملغاة بالفعل.");

    const supplierRef = col.suppliers().doc(purchase.supplierId);
    const productRefs = purchase.items.map((item) => col.products().doc(item.productId));
    const supplierSnapshot = await transaction.get(supplierRef);
    const productSnapshots = productRefs.length ? await transaction.getAll(...productRefs) : [];

    productSnapshots.forEach((productSnapshot, index) => {
      const item = purchase.items[index];
      if (!productSnapshot.exists) return;
      const available = Number(productSnapshot.get("quantity") ?? 0);
      if (available < item.quantity) {
        throw new AppError(
          "CONFLICT",
          `لا يمكن إلغاء الفاتورة: المتاح من "${item.name}" (${available}) أقل من الكمية المشتراة (${item.quantity}). غالبًا اتباع جزء منها.`,
        );
      }
    });

    const changes: ProductChange[] = [];
    productSnapshots.forEach((productSnapshot, index) => {
      if (!productSnapshot.exists) return;
      const item = purchase.items[index];
      const before = Number(productSnapshot.get("quantity") ?? 0);
      const after = before - item.quantity;
      transaction.set(
        productRefs[index],
        { quantity: after, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      transaction.set(col.stockMovements().doc(), {
        productId: productSnapshot.id,
        productName: item.name,
        productCode: item.code,
        type: "صرف من المخزون",
        quantity: item.quantity,
        quantityBefore: before,
        quantityAfter: after,
        reason: `إلغاء فاتورة المشتريات ${purchase.number}: ${reason}`,
        refType: "مشتريات",
        refId: id,
        refNumber: purchase.number,
        byUid: user.uid,
        byName: user.name,
        at: FieldValue.serverTimestamp(),
      });
      changes.push({
        before: inventoryFields(productSnapshot),
        after: inventoryFields(productSnapshot, { quantity: after }),
      });
    });

    if (supplierSnapshot.exists) {
      const balance = supplierBalanceAfter(
        { totalPurchases: supplierSnapshot.get("totalPurchases"), paid: supplierSnapshot.get("paid") },
        { total: purchase.total, paid: purchase.paid },
        -1,
      );
      transaction.set(supplierRef, { ...balance, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }

    transaction.set(
      purchaseRef,
      {
        status: "ملغاة",
        cancelReason: reason,
        cancelledAt: FieldValue.serverTimestamp(),
        cancelledByName: user.name,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    return { purchase, changes };
  });

  await syncInventorySummary(outcome.changes);
  return outcome.purchase;
}
