import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import {
  COMPLETED_WAITING_STATUSES,
  HELD_DEVICE_ALERT_DAYS,
  heldDeviceDays,
  isHeldCompletedRepair,
  isRepairCompletedWaiting,
  repairCompletedAt,
  type HeldDeviceAlert,
  type Repair,
} from "@/lib/types";

import { col, docToPlain } from "./collections";
import { writeHeldAlertsSummary } from "./held-alerts-summary";
import { notify } from "./notifications";
import { applyLiveCustomerFields } from "./sync-customer";

const SCAN_LIMIT = 400;
const PAGE_LIMIT_MAX = 40;
const MAX_NOTIFICATIONS_PER_RUN = 20;

let inQueryDisabledUntil = 0;

function toAlert(repair: Repair, now: number): HeldDeviceAlert | null {
  if (repair.archived || !isRepairCompletedWaiting(repair.status)) return null;
  const completedAt = repairCompletedAt(repair);
  if (!completedAt) return null;
  const daysHeld = heldDeviceDays(completedAt, now);
  return {
    id: repair.id,
    number: repair.number,
    customerId: repair.customerId,
    customerName: repair.customerName,
    customerPhone: repair.customerPhone,
    deviceId: repair.deviceId,
    deviceType: repair.device?.deviceType ?? "",
    brand: repair.device?.brand,
    model: repair.device?.model,
    serial: repair.device?.serial,
    size: repair.device?.category,
    status: repair.status,
    completedAt,
    receivedAt: repair.receivedAt,
    daysHeld,
    remaining: repair.remaining ?? 0,
    overdue: daysHeld >= HELD_DEVICE_ALERT_DAYS,
  };
}

async function loadCompletedWaitingRepairs(): Promise<Repair[]> {
  const snapshots = await Promise.all(
    COMPLETED_WAITING_STATUSES.map((status) =>
      col.repairs().where("status", "==", status).orderBy("receivedAt", "desc").limit(SCAN_LIMIT).get(),
    ),
  );
  const byId = new Map<string, Repair>();
  for (const snapshot of snapshots) {
    for (const doc of snapshot.docs) {
      byId.set(doc.id, docToPlain<Repair>(doc));
    }
  }
  return [...byId.values()];
}

export async function listHeldDeviceAlerts(): Promise<{
  items: HeldDeviceAlert[];
  pendingNotify: Repair[];
}> {
  const now = Date.now();
  const repairs = await loadCompletedWaitingRepairs();
  const waiting = repairs.filter((repair) => !repair.archived && isRepairCompletedWaiting(repair.status));
  const live = await applyLiveCustomerFields(waiting);
  const items = live
    .map((repair) => toAlert(repair, now))
    .filter((item): item is HeldDeviceAlert => Boolean(item))
    .sort((left, right) => {
      if (left.overdue !== right.overdue) return left.overdue ? -1 : 1;
      return right.daysHeld - left.daysHeld || right.completedAt.localeCompare(left.completedAt);
    });
  const pendingNotify = live.filter((repair) => isHeldCompletedRepair(repair, now) && !repair.heldAlertSentAt);
  await writeHeldAlertsSummary(
    {
      count: items.length,
      overdueCount: items.filter((item) => item.overdue).length,
      hasAlerts: items.some((item) => item.overdue),
    },
    "cron-scan",
  ).catch((error) => console.error("[تنبيهات الأجهزة] تعذّر حفظ الملخص", error));
  return { items, pendingNotify };
}

async function loadPageRepairs(limit: number, cursor?: string): Promise<Repair[]> {
  const pageSize = Math.min(PAGE_LIMIT_MAX, Math.max(1, limit));
  let cursorSnap: FirebaseFirestore.DocumentSnapshot | null = null;
  if (cursor) {
    cursorSnap = await col.repairs().doc(cursor).get();
  }

  if (Date.now() >= inQueryDisabledUntil) {
    try {
      let query: FirebaseFirestore.Query = col
        .repairs()
        .where("status", "in", [...COMPLETED_WAITING_STATUSES])
        .orderBy("receivedAt", "desc");
      if (cursorSnap?.exists) query = query.startAfter(cursorSnap);
      const snapshot = await query.limit(pageSize + 1).get();
      return snapshot.docs.map((doc) => docToPlain<Repair>(doc));
    } catch (error) {
      inQueryDisabledUntil = Date.now() + 30 * 60 * 1000;
      console.error("[تنبيهات الأجهزة] الاستعلام المركّب غير متاح، سيتم استخدام استعلامين محدودين", error);
    }
  }

  const snapshots = await Promise.all(
    COMPLETED_WAITING_STATUSES.map(async (status) => {
      let query: FirebaseFirestore.Query = col.repairs().where("status", "==", status).orderBy("receivedAt", "desc");
      if (cursorSnap?.exists) query = query.startAfter(cursorSnap);
      return query.limit(pageSize + 1).get();
    }),
  );
  const byId = new Map<string, Repair>();
  for (const snapshot of snapshots) {
    for (const doc of snapshot.docs) {
      byId.set(doc.id, docToPlain<Repair>(doc));
    }
  }
  return [...byId.values()].sort((left, right) => String(right.receivedAt).localeCompare(String(left.receivedAt)));
}

/** صفحة واحدة لشاشة التنبيهات — لا تمسح مئات المستندات. */
export async function listHeldDeviceAlertsPage(
  limit: number,
  cursor?: string,
): Promise<{
  items: HeldDeviceAlert[];
  nextCursor: string | null;
  pendingNotify: Repair[];
}> {
  const pageSize = Math.min(PAGE_LIMIT_MAX, Math.max(1, limit));
  const repairs = await loadPageRepairs(pageSize, cursor);
  const waiting = repairs.filter((repair) => !repair.archived && isRepairCompletedWaiting(repair.status));
  const page = waiting.slice(0, pageSize);
  const live = await applyLiveCustomerFields(page);
  const now = Date.now();
  const items = live
    .map((repair) => toAlert(repair, now))
    .filter((item): item is HeldDeviceAlert => Boolean(item));
  const pendingNotify = live.filter((repair) => isHeldCompletedRepair(repair, now) && !repair.heldAlertSentAt);
  const nextCursor = waiting.length > pageSize ? page[page.length - 1]?.id ?? null : null;
  return { items, nextCursor, pendingNotify };
}

export async function notifyHeldDeviceAlerts(pending: Repair[]): Promise<number> {
  let sent = 0;
  for (const repair of pending.slice(0, MAX_NOTIFICATIONS_PER_RUN)) {
    const days = heldDeviceDays(repairCompletedAt(repair));
    const deviceLabel = repair.device?.deviceType || "جهاز";
    try {
      await col.repairs().doc(repair.id).set({ heldAlertSentAt: FieldValue.serverTimestamp() }, { merge: true });
      await notify({
        kind: "صيانة",
        title: `جهاز بقاله ${HELD_DEVICE_ALERT_DAYS} يوم`,
        body: `${deviceLabel} رقم ${repair.number} للعميل ${repair.customerName} خلصت صيانته وبقاله ${days} يوم في المركز بدون تسليم.`,
        link: `/device-alerts`,
        targetRole: "الجميع",
      });
      sent += 1;
    } catch (error) {
      console.error("[تعذّر إرسال تنبيه جهاز محتجز]", repair.id, error);
    }
  }
  return sent;
}
