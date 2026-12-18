import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import { applyHeldSummaryDelta, summaryFromAlerts, type HeldSummaryChange, type HeldSummaryCounts } from "@/lib/held-alert-math";
import { db } from "@/lib/firebase/admin";

import { col } from "./collections";

const HELD_ALERTS_DOC = "heldAlerts";

export type HeldAlertsSummaryResult = HeldSummaryCounts & {
  initialized: boolean;
  source: string;
};

/**
 * لا يُرجع أصفارًا وكأنها حقيقة عند غياب الملخص.
 * التهيئة الكاملة تتم عبر cron اليومي أو التحديثات التدريجية.
 */
export async function getHeldAlertsSummary(): Promise<HeldAlertsSummaryResult> {
  const snapshot = await col.settings().doc(HELD_ALERTS_DOC).get();
  if (!snapshot.exists) {
    return { count: 0, overdueCount: 0, hasAlerts: false, initialized: false, source: "missing" };
  }
  const source = String(snapshot.get("source") ?? "unknown");
  if (source === "uninitialized" || source === "missing") {
    return { count: 0, overdueCount: 0, hasAlerts: false, initialized: false, source };
  }
  const counts = summaryFromAlerts(snapshot.get("overdueCount"), snapshot.get("count"));
  return { ...counts, initialized: true, source };
}

export async function writeHeldAlertsSummary(data: HeldSummaryCounts, source: string): Promise<void> {
  const next = summaryFromAlerts(data.overdueCount, data.count);
  await col.settings().doc(HELD_ALERTS_DOC).set(
    {
      ...next,
      source,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
}

export async function applyHeldAlertsChange(change: HeldSummaryChange): Promise<void> {
  const ref = col.settings().doc(HELD_ALERTS_DOC);
  await db().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.get("source") === "uninitialized") {
      // لا نبدأ عدادًا من الصفر على بيانات تاريخية غير ممسوحة
      return;
    }
    const current = summaryFromAlerts(snapshot.get("overdueCount"), snapshot.get("count"));
    const next = applyHeldSummaryDelta(current, change);
    transaction.set(
      ref,
      {
        ...next,
        source: "incremental",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });
}

export async function applyHeldAlertsChangeSafely(change: HeldSummaryChange): Promise<void> {
  try {
    const hasChange = Boolean(change.enteringWaiting || change.leavingWaiting || change.leavingOverdue);
    if (!hasChange) return;
    await applyHeldAlertsChange(change);
  } catch (error) {
    console.error("[تنبيهات الأجهزة] تعذّر تحديث الملخص", error);
  }
}
