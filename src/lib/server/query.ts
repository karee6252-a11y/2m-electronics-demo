import "server-only";

import { QUOTA_USER_MESSAGE } from "@/lib/messages";
import { isQuotaError } from "@/lib/quota";
import { startOfBusinessDay, startOfBusinessMonth, startOfNextBusinessDay } from "@/lib/stats-math";

import { docToPlain } from "./collections";
import { AppError } from "./http";
import { tripIfQuota } from "./quota-guard";

/**
 * ترقيم صفحات بالمؤشّر: يُرسل معرّف آخر عنصر ويُستكمل من بعده.
 * يمنع تحميل آلاف السجلات دفعة واحدة.
 */
export async function paginate<T extends { id: string }>(
  baseQuery: FirebaseFirestore.Query,
  options: { limit: number; cursor?: string; collection: FirebaseFirestore.CollectionReference },
): Promise<{ items: T[]; nextCursor: string | null }> {
  try {
    let query = baseQuery;
    if (options.cursor) {
      const cursorSnapshot = await options.collection.doc(options.cursor).get();
      if (cursorSnapshot.exists) query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.limit(options.limit + 1).get();
    const docs = snapshot.docs.slice(0, options.limit);
    const items = docs.map((doc) => docToPlain<T>(doc));
    const nextCursor = snapshot.docs.length > options.limit ? docs[docs.length - 1]?.id ?? null : null;
    return { items, nextCursor };
  } catch (error) {
    tripIfQuota(error);
    if (isQuotaError(error)) {
      throw new AppError("QUOTA", QUOTA_USER_MESSAGE);
    }
    throw error;
  }
}

export function dateRange(from?: string, to?: string): { start: Date; end: Date } {
  // التواريخ المختارة أيام بتوقيت المحل: من أول لحظة في يوم "من" لآخر لحظة في يوم "إلى".
  const end = to
    ? new Date(startOfNextBusinessDay(new Date(`${to}T12:00:00.000Z`)).getTime() - 1)
    : new Date();
  const start = from
    ? startOfBusinessDay(new Date(`${from}T12:00:00.000Z`))
    : new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    const fallbackEnd = new Date();
    return { start: new Date(fallbackEnd.getTime() - 29 * 24 * 60 * 60 * 1000), end: fallbackEnd };
  }
  return { start, end };
}

/** بداية اليوم بتوقيت المحل (القاهرة)، وليس بتوقيت الخادم. */
export function startOfToday(): Date {
  return startOfBusinessDay();
}

/** بداية الشهر بتوقيت المحل (القاهرة). */
export function startOfMonth(): Date {
  return startOfBusinessMonth();
}
