import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import { applyDailyStatsDelta, dayKeyFromDate, emptyDailyStats, type DailyStatsShape } from "@/lib/stats-math";
import { db } from "@/lib/firebase/admin";

import { col } from "./collections";

export function dailyStatsRef(dayKey = dayKeyFromDate()) {
  return col.dailyStats().doc(dayKey);
}

/**
 * مستند إحصاء يومي إضافي في dailyStats/{YYYY-MM-DD}.
 * لا يمسّ الفواتير أو الصيانات الأصلية.
 */
export async function readDailyStats(dayKey = dayKeyFromDate()): Promise<{
  initialized: boolean;
  stats: DailyStatsShape;
  dayKey: string;
}> {
  const snapshot = await dailyStatsRef(dayKey).get();
  if (!snapshot.exists) {
    return { initialized: false, stats: emptyDailyStats(), dayKey };
  }
  return {
    initialized: true,
    dayKey,
    stats: applyDailyStatsDelta(snapshot.data() as Partial<DailyStatsShape>, {}),
  };
}

export async function bumpDailyStats(delta: Partial<DailyStatsShape>, dayKey = dayKeyFromDate()): Promise<void> {
  const ref = dailyStatsRef(dayKey);
  await db().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists
      ? applyDailyStatsDelta(snapshot.data() as Partial<DailyStatsShape>, {})
      : emptyDailyStats();
    const next = applyDailyStatsDelta(current, delta);
    transaction.set(
      ref,
      {
        ...next,
        dayKey,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });
}

export async function bumpDailyStatsSafely(delta: Partial<DailyStatsShape>, dayKey?: string): Promise<void> {
  try {
    await bumpDailyStats(delta, dayKey);
  } catch (error) {
    console.error("[إحصاء يومي] تعذّر التحديث", error);
  }
}

/**
 * يصحّح أرقام مبيعات اليوم في مستند الإحصاء من الفواتير الفعلية لو كانت مختلفة
 * (مثلًا فواتير اتلغت قبل ما الإلغاء يبدأ يخصم من الإحصاء). لا يلمس الفواتير نفسها.
 */
export async function reconcileDailySalesSafely(
  dayKey: string,
  sales: Pick<DailyStatsShape, "salesTotal" | "salesCount" | "salesCost" | "byEmployee" | "byPayment">,
): Promise<void> {
  try {
    await dailyStatsRef(dayKey).update({
      salesTotal: sales.salesTotal,
      salesCount: sales.salesCount,
      salesCost: sales.salesCost,
      byEmployee: sales.byEmployee ?? {},
      byPayment: sales.byPayment ?? {},
      reconciledAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("[إحصاء يومي] تعذّر تصحيح مبيعات اليوم", error);
  }
}

/** نفس مقدار الإضافة اللي اتعمل للفاتورة عند إنشائها — لاستخدامه بالسالب عند الإلغاء أو الحذف. */
export function invoiceSalesDelta(invoice: {
  total?: number;
  totalCost?: number;
  createdByName?: string;
  paymentMethod?: string;
}): Partial<DailyStatsShape> {
  const total = Number(invoice.total ?? 0);
  return {
    salesTotal: total,
    salesCount: 1,
    salesCost: Number(invoice.totalCost ?? 0),
    byEmployee: invoice.createdByName ? { [invoice.createdByName]: total } : undefined,
    byPayment: invoice.paymentMethod ? { [invoice.paymentMethod]: total } : undefined,
  };
}

function negate(delta: Partial<DailyStatsShape>): Partial<DailyStatsShape> {
  const flip = (map?: Record<string, number>) =>
    map ? Object.fromEntries(Object.entries(map).map(([key, value]) => [key, -value])) : undefined;
  return {
    salesTotal: -(delta.salesTotal ?? 0),
    salesCount: -(delta.salesCount ?? 0),
    salesCost: -(delta.salesCost ?? 0),
    byEmployee: flip(delta.byEmployee),
    byPayment: flip(delta.byPayment),
  };
}

/**
 * يشيل فاتورة ملغاة/محذوفة من إحصاء يومها (يوم إنشائها بتوقيت المحل)،
 * عشان "مبيعات اليوم" وعدد الفواتير ما يحسبوهاش. الفاتورة نفسها تفضل في السجل.
 */
export async function removeInvoiceFromDailyStatsSafely(invoice: {
  total?: number;
  totalCost?: number;
  createdByName?: string;
  paymentMethod?: string;
  createdAt?: string;
}): Promise<void> {
  const created = invoice.createdAt ? new Date(invoice.createdAt) : new Date();
  const dayKey = dayKeyFromDate(Number.isNaN(created.getTime()) ? new Date() : created);
  await bumpDailyStatsSafely(negate(invoiceSalesDelta(invoice)), dayKey);
}
