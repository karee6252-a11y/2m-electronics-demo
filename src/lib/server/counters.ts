import "server-only";

import { FieldValue, type Transaction } from "@/lib/demo/fake-firestore";

import { col } from "./collections";

/**
 * توليد أرقام تسلسلية فريدة داخل معاملة، بحيث يستحيل تكرار رقم فاتورة
 * أو رقم عملية صيانة حتى عند الاستخدام من عدة أجهزة في نفس اللحظة.
 */

export type CounterScope = "invoice" | "repair" | "customer" | "device" | "product" | "purchase";

const PREFIX_FALLBACK: Record<CounterScope, string> = {
  invoice: "فاتورة",
  repair: "صيانة",
  customer: "عميل",
  device: "جهاز",
  product: "منتج",
  purchase: "مشتريات",
};

function counterId(scope: CounterScope, year: number): string {
  return `${scope}-${year}`;
}

interface NextNumberOptions {
  scope: CounterScope;
  year?: number;
  prefix?: string;
  startAt?: number;
  padding?: number;
}

/** يجب استدعاؤها داخل معاملة Firestore. */
export function nextSequentialNumber(
  transactionCounterValue: number,
  options: NextNumberOptions,
): string {
  const year = options.year ?? new Date().getFullYear();
  const prefix = options.prefix?.trim() || PREFIX_FALLBACK[options.scope];
  const padded = String(transactionCounterValue).padStart(options.padding ?? 6, "0");
  return `${prefix}-${year}-${padded}`;
}

export async function readCounterInTransaction(
  transaction: Transaction,
  options: NextNumberOptions,
): Promise<{ value: number; ref: FirebaseFirestore.DocumentReference }> {
  const year = options.year ?? new Date().getFullYear();
  const ref = col.counters().doc(counterId(options.scope, year));
  const snapshot = await transaction.get(ref);
  const startAt = Math.max(1, options.startAt ?? 1);
  const current = snapshot.exists ? Number(snapshot.get("value") ?? 0) : 0;
  const value = current > 0 ? current + 1 : startAt;
  return { value, ref };
}

export function writeCounterInTransaction(
  transaction: Transaction,
  ref: FirebaseFirestore.DocumentReference,
  value: number,
) {
  transaction.set(
    ref,
    { value, updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
}

/** ترقيم بسيط غير معاملاتي للأكواد الداخلية (عملاء/أجهزة/منتجات). */
export async function nextSimpleCode(scope: CounterScope, prefix: string, padding = 5): Promise<string> {
  const ref = col.counters().doc(`${scope}-code`);
  const value = await col
    .counters()
    .firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const current = snapshot.exists ? Number(snapshot.get("value") ?? 0) : 0;
      const next = current + 1;
      transaction.set(ref, { value: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return next;
    });
  return `${prefix}${String(value).padStart(padding, "0")}`;
}
