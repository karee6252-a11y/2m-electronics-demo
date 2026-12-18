import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";

import { col } from "./collections";

/**
 * عند إلغاء فاتورة أو عملية صيانة: دفعاتها تبقى في السجل (للمراجعة) لكن تُعلَّم "ملغاة"
 * حتى لا تُحتسب في أي رصيد أو إجمالي، ولا تُنسب لأي فاتورة جديدة تُنشأ بدلها.
 * الدفعات مربوطة بمعرّف المستند (refId) وليس برقم الفاتورة، فلا يمكن أن تنتقل لفاتورة أخرى.
 */
export async function setPaymentsVoided(
  refId: string,
  voided: boolean,
  reason?: string,
): Promise<{ count: number; amount: number }> {
  const snapshot = await col.payments().where("refId", "==", refId).limit(200).get();
  const targets = snapshot.docs.filter((doc) => Boolean(doc.get("voided")) !== voided);
  if (targets.length === 0) return { count: 0, amount: 0 };

  const batch = db().batch();
  let amount = 0;
  for (const doc of targets) {
    amount += Number(doc.get("amount") ?? 0);
    batch.set(
      doc.ref,
      voided
        ? { voided: true, voidedAt: FieldValue.serverTimestamp(), voidReason: reason ?? "إلغاء العملية" }
        : { voided: false, voidedAt: FieldValue.delete(), voidReason: FieldValue.delete() },
      { merge: true },
    );
  }
  await batch.commit();
  return { count: targets.length, amount };
}

export async function setPaymentsVoidedSafely(refId: string, voided: boolean, reason?: string) {
  try {
    return await setPaymentsVoided(refId, voided, reason);
  } catch (error) {
    console.error("[المدفوعات] تعذّر تحديث حالة دفعات العملية الملغاة", error);
    return { count: 0, amount: 0 };
  }
}
