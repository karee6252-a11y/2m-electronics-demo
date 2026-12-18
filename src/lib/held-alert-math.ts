export interface HeldSummaryCounts {
  count: number;
  overdueCount: number;
  hasAlerts: boolean;
}

export interface HeldSummaryChange {
  enteringWaiting?: boolean;
  leavingWaiting?: boolean;
  leavingOverdue?: boolean;
}

function safeCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

/** يحدّث ملخص الأجهزة المحتجزة تدريجيًا دون السماح بعدّاد سالب. */
export function applyHeldSummaryDelta(
  current: Partial<HeldSummaryCounts> | null | undefined,
  change: HeldSummaryChange,
): HeldSummaryCounts {
  let count = safeCount(current?.count);
  let overdueCount = safeCount(current?.overdueCount);

  if (change.enteringWaiting) count += 1;
  if (change.leavingWaiting) count = Math.max(0, count - 1);
  if (change.leavingOverdue) overdueCount = Math.max(0, overdueCount - 1);
  if (overdueCount > count) overdueCount = count;

  return {
    count,
    overdueCount,
    hasAlerts: overdueCount > 0,
  };
}

export function summaryFromAlerts(overdueCount: number, waitingCount: number): HeldSummaryCounts {
  const count = safeCount(waitingCount);
  const overdue = Math.min(count, safeCount(overdueCount));
  return { count, overdueCount: overdue, hasAlerts: overdue > 0 };
}
