import "server-only";

import { FieldValue, type CollectionReference, type DocumentData } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import { col } from "@/lib/server/collections";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms } from "@/lib/server/search-index";

const CHUNK = 400;
const GET_ALL_CHUNK = 100;

type CustomerFields = {
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
};

/**
 * يحدّث الاسم والهاتف المنسوخين على الصيانات والأجهزة والفواتير والمدفوعات
 * حتى تظهر بيانات العميل الحالية في كل البنود.
 */
export async function syncCustomerRelatedRecords(
  customerId: string,
  next: { name: string; phone: string },
) {
  const name = next.name.trim();
  const phone = next.phone.trim();
  if (!customerId || (!name && !phone)) return;

  await Promise.all([
    patchByCustomerId(col.devices(), customerId, (data) =>
      pruneUndefined({
        customerId,
        customerName: name || data.customerName,
        customerPhone: phone || data.customerPhone,
        updatedAt: FieldValue.serverTimestamp(),
      }),
    ),
    patchByCustomerId(col.repairs(), customerId, (data) => {
      const customerName = name || String(data.customerName ?? "");
      const customerPhone = phone || String(data.customerPhone ?? "");
      const device = (data.device ?? {}) as { deviceType?: string; brand?: string; serial?: string };
      return pruneUndefined({
        customerId,
        customerName,
        customerPhone,
        updatedAt: FieldValue.serverTimestamp(),
        searchTerms: buildSearchTerms([
          String(data.number ?? ""),
          String(data.barcode ?? ""),
          customerName,
          customerPhone,
          device.deviceType,
          device.brand,
          device.serial,
        ]),
      });
    }),
    patchByCustomerId(col.invoices(), customerId, (data) => {
      const customerName = name || String(data.customerName ?? "");
      const customerPhone = phone || String(data.customerPhone ?? "");
      return pruneUndefined({
        customerId,
        customerName,
        customerPhone,
        updatedAt: FieldValue.serverTimestamp(),
        searchTerms: buildSearchTerms([String(data.number ?? ""), String(data.barcode ?? ""), customerName, customerPhone]),
      });
    }),
    patchByCustomerId(col.payments(), customerId, () =>
      pruneUndefined({
        customerId,
        customerName: name || undefined,
      }),
    ),
  ]);
}

/**
 * عند عرض الصيانة (أو أي بند مرتبط بعميل) نقرأ الاسم والهاتف الحاليين من بطاقة العميل
 * حتى لو النسخة المحفوظة على العملية قديمة.
 */
export async function applyLiveCustomerFields<T extends CustomerFields>(items: T[]): Promise<T[]> {
  const ids = [...new Set(items.map((item) => item.customerId).filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return items;

  const firestore = db();
  const snapshots = [];
  for (let index = 0; index < ids.length; index += GET_ALL_CHUNK) {
    const refs = ids.slice(index, index + GET_ALL_CHUNK).map((id) => col.customers().doc(id));
    snapshots.push(...(await firestore.getAll(...refs)));
  }

  const live = new Map<string, { name: string; phone: string }>();
  for (const snapshot of snapshots) {
    if (!snapshot.exists) continue;
    live.set(snapshot.id, {
      name: String(snapshot.get("name") ?? "").trim(),
      phone: String(snapshot.get("phone") ?? "").trim(),
    });
  }

  return items.map((item) => {
    const current = item.customerId ? live.get(item.customerId) : undefined;
    if (!current) return item;
    return {
      ...item,
      customerName: current.name || item.customerName,
      customerPhone: current.phone || item.customerPhone,
    };
  });
}

/** عندما يكون العميل معروفًا مسبقًا (ملف العميل) — بدون قراءات إضافية. */
export function applyKnownCustomerFields<T extends CustomerFields>(
  items: T[],
  customer: { id: string; name: string; phone: string },
): T[] {
  const name = customer.name.trim();
  const phone = customer.phone.trim();
  return items.map((item) => {
    if (item.customerId && item.customerId !== customer.id) return item;
    return {
      ...item,
      customerName: name || item.customerName,
      customerPhone: phone || item.customerPhone,
    };
  });
}

async function patchByCustomerId(
  collection: CollectionReference,
  customerId: string,
  build: (data: DocumentData) => object,
) {
  const snapshot = await collection.where("customerId", "==", customerId).get();
  if (snapshot.empty) return;
  const firestore = db();
  for (let index = 0; index < snapshot.docs.length; index += CHUNK) {
    const batch = firestore.batch();
    for (const doc of snapshot.docs.slice(index, index + CHUNK)) {
      batch.set(doc.ref, build(doc.data()), { merge: true });
    }
    await batch.commit();
  }
}
