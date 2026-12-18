/**
 * دوال خالصة لإحصاءات اليوم — قابلة للاختبار بدون Firestore.
 */

export interface DailyStatsShape {
  salesTotal: number;
  salesCount: number;
  salesCost: number;
  repairsReceived: number;
  repairsDelivered: number;
  repairsRevenue: number;
  expensesTotal: number;
  byEmployee?: Record<string, number>;
  byPayment?: Record<string, number>;
}

export function emptyDailyStats(): DailyStatsShape {
  return {
    salesTotal: 0,
    salesCount: 0,
    salesCost: 0,
    repairsReceived: 0,
    repairsDelivered: 0,
    repairsRevenue: 0,
    expensesTotal: 0,
  };
}

/**
 * يوم العمل يُحسب بتوقيت المحل (القاهرة) وليس بتوقيت الخادم (Vercel = UTC)،
 * وإلا "مبيعات اليوم" تفضل شايلة أرقام امبارح لساعتين/تلاتة بعد نص الليل.
 */
export const BUSINESS_TIMEZONE = "Africa/Cairo";

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function zonedParts(date: Date, timeZone: string) {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFormatters.set(timeZone, formatter);
  }
  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour === 24 ? 0 : values.hour,
    minute: values.minute,
    second: values.second,
  };
}

/** فرق توقيت المنطقة عن UTC بالمللي ثانية في لحظة معيّنة (يراعي التوقيت الصيفي). */
export function timeZoneOffsetMs(date: Date, timeZone = BUSINESS_TIMEZONE): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** مفتاح اليوم YYYY-MM-DD بتوقيت المحل. */
export function dayKeyFromDate(date = new Date(), timeZone = BUSINESS_TIMEZONE): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** أول لحظة في يوم العمل الحالي (نص الليل بتوقيت المحل) كتاريخ UTC حقيقي. */
export function startOfBusinessDay(date = new Date(), timeZone = BUSINESS_TIMEZONE): Date {
  const [y, m, d] = dayKeyFromDate(date, timeZone).split("-").map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  let start = utcMidnight - timeZoneOffsetMs(new Date(utcMidnight), timeZone);
  start = utcMidnight - timeZoneOffsetMs(new Date(start), timeZone);
  return new Date(start);
}

/** أول لحظة في يوم العمل التالي. */
export function startOfNextBusinessDay(date = new Date(), timeZone = BUSINESS_TIMEZONE): Date {
  const start = startOfBusinessDay(date, timeZone).getTime();
  return startOfBusinessDay(new Date(start + 26 * 60 * 60 * 1000), timeZone);
}

/** أول لحظة في شهر العمل الحالي بتوقيت المحل. */
export function startOfBusinessMonth(date = new Date(), timeZone = BUSINESS_TIMEZONE): Date {
  const [y, m] = dayKeyFromDate(date, timeZone).split("-").map(Number);
  return startOfBusinessDay(new Date(Date.UTC(y, m - 1, 1, 12)), timeZone);
}

/** الفاتورة الملغاة لا تدخل في أي إجمالي مبيعات أو عدد فواتير. */
export function isActiveInvoice(invoice: { status?: string | null; deleted?: unknown }): boolean {
  return invoice.status !== "ملغاة" && !invoice.deleted;
}

/** إجماليات المبيعات من الفواتير نفسها (مصدر الحقيقة) مع استبعاد الملغاة. */
export function summarizeActiveInvoices(
  invoices: {
    status?: string | null;
    deleted?: unknown;
    total?: number;
    totalCost?: number;
    createdByName?: string;
    paymentMethod?: string;
  }[],
): Pick<DailyStatsShape, "salesTotal" | "salesCount" | "salesCost" | "byEmployee" | "byPayment"> {
  const byEmployee: Record<string, number> = {};
  const byPayment: Record<string, number> = {};
  let salesTotal = 0;
  let salesCount = 0;
  let salesCost = 0;
  for (const invoice of invoices) {
    if (!isActiveInvoice(invoice)) continue;
    const total = safe(invoice.total);
    salesTotal += total;
    salesCount += 1;
    salesCost += safe(invoice.totalCost);
    if (invoice.createdByName) {
      const key = String(invoice.createdByName).slice(0, 80);
      byEmployee[key] = (byEmployee[key] ?? 0) + total;
    }
    if (invoice.paymentMethod) {
      const key = String(invoice.paymentMethod).slice(0, 80);
      byPayment[key] = (byPayment[key] ?? 0) + total;
    }
  }
  return { salesTotal, salesCount, salesCost, byEmployee, byPayment };
}

function safe(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

function mergeNamedTotals(
  current: Record<string, number> | undefined,
  delta: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!delta || Object.keys(delta).length === 0) return current;
  const next = { ...(current ?? {}) };
  for (const [key, value] of Object.entries(delta)) {
    const name = String(key).slice(0, 80);
    next[name] = Math.max(0, (Number(next[name]) || 0) + (Number(value) || 0));
  }
  return next;
}

/** يطبّق دلتا على مستند إحصاء يومي دون السماح بقيم سالبة في العدادات. */
export function applyDailyStatsDelta(
  current: Partial<DailyStatsShape> | null | undefined,
  delta: Partial<DailyStatsShape>,
): DailyStatsShape {
  const base = { ...emptyDailyStats(), ...(current ?? {}) };
  return {
    salesTotal: Math.max(0, safe(base.salesTotal) + safe(delta.salesTotal)),
    salesCount: Math.max(0, Math.round(safe(base.salesCount) + safe(delta.salesCount))),
    salesCost: Math.max(0, safe(base.salesCost) + safe(delta.salesCost)),
    repairsReceived: Math.max(0, Math.round(safe(base.repairsReceived) + safe(delta.repairsReceived))),
    repairsDelivered: Math.max(0, Math.round(safe(base.repairsDelivered) + safe(delta.repairsDelivered))),
    repairsRevenue: Math.max(0, safe(base.repairsRevenue) + safe(delta.repairsRevenue)),
    expensesTotal: Math.max(0, safe(base.expensesTotal) + safe(delta.expensesTotal)),
    byEmployee: mergeNamedTotals(base.byEmployee, delta.byEmployee),
    byPayment: mergeNamedTotals(base.byPayment, delta.byPayment),
  };
}

export interface InventorySummaryShape {
  productsCount: number;
  totalQuantity: number;
  wholesaleValue: number;
  costValue: number;
  saleValue: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export function emptyInventorySummary(): InventorySummaryShape {
  return {
    productsCount: 0,
    totalQuantity: 0,
    wholesaleValue: 0,
    costValue: 0,
    saleValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  };
}

export function productInventoryContribution(product: {
  quantity?: unknown;
  wholesalePrice?: unknown;
  costPrice?: unknown;
  salePrice?: unknown;
  minQuantity?: unknown;
  archived?: unknown;
}): InventorySummaryShape {
  if (product.archived) return emptyInventorySummary();
  const quantity = safe(product.quantity);
  const wholesalePrice = safe(product.wholesalePrice);
  const costPrice = safe(product.costPrice);
  const salePrice = safe(product.salePrice);
  const minQuantity = safe(product.minQuantity);
  return {
    productsCount: 1,
    totalQuantity: quantity,
    wholesaleValue: quantity * wholesalePrice,
    costValue: quantity * costPrice,
    saleValue: quantity * salePrice,
    lowStockCount: minQuantity > 0 && quantity <= minQuantity ? 1 : 0,
    outOfStockCount: quantity <= 0 ? 1 : 0,
  };
}

export function applyInventoryDelta(
  current: Partial<InventorySummaryShape> | null | undefined,
  remove: InventorySummaryShape,
  add: InventorySummaryShape,
): InventorySummaryShape {
  const base = { ...emptyInventorySummary(), ...(current ?? {}) };
  return {
    productsCount: Math.max(0, Math.round(safe(base.productsCount) - remove.productsCount + add.productsCount)),
    totalQuantity: Math.max(0, safe(base.totalQuantity) - remove.totalQuantity + add.totalQuantity),
    wholesaleValue: Math.max(0, safe(base.wholesaleValue) - remove.wholesaleValue + add.wholesaleValue),
    costValue: Math.max(0, safe(base.costValue) - remove.costValue + add.costValue),
    saleValue: Math.max(0, safe(base.saleValue) - remove.saleValue + add.saleValue),
    lowStockCount: Math.max(0, Math.round(safe(base.lowStockCount) - remove.lowStockCount + add.lowStockCount)),
    outOfStockCount: Math.max(0, Math.round(safe(base.outOfStockCount) - remove.outOfStockCount + add.outOfStockCount)),
  };
}

/** أقصى مدة فترة للتقرير بالأيام — يمنع سحب آلاف المستندات. */
export const MAX_REPORT_RANGE_DAYS = 92;

export function clampReportRangeDays(fromMs: number, toMs: number, maxDays = MAX_REPORT_RANGE_DAYS): number {
  const days = Math.max(1, Math.ceil((toMs - fromMs) / (24 * 60 * 60 * 1000)) + 1);
  return Math.min(days, maxDays);
}
