/** حالات الصيانة النشطة في المركز — التعريف المعتمد سابقًا في لوحة التحكم. */
export const ACTIVE_REPAIR_STATUSES = [
  "تم الاستلام",
  "تحت الفحص",
  "قيد الصيانة",
  "في انتظار قطعة غيار",
  "تم الإصلاح",
] as const;

export type ActiveRepairStatus = (typeof ACTIVE_REPAIR_STATUSES)[number];

export function isRepairActive(status: string | undefined): boolean {
  return (ACTIVE_REPAIR_STATUSES as readonly string[]).includes(String(status ?? ""));
}

/** حد أعلى لعدد مستندات الصيانة النشطة المقروءة للوحة التحكم. */
export const DASHBOARD_ACTIVE_REPAIRS_LIMIT = 100;

/**
 * يعدّ الصيانات النشطة من مجموعة محدودة من المستندات وفق الحالات المعتمدة.
 * لا يشمل «جاهز للاستلام» (يُحسب منفصلاً) ولا التسليم/الإلغاء.
 */
export function countActiveRepairs(
  docs: Array<{ status?: string; archived?: boolean }>,
  limit = DASHBOARD_ACTIVE_REPAIRS_LIMIT,
): number {
  let count = 0;
  for (const doc of docs.slice(0, limit)) {
    if (doc.archived) continue;
    if (!isRepairActive(doc.status)) continue;
    count += 1;
  }
  return count;
}
