/** أدوات التنسيق العربية (تواريخ، أرقام، مبالغ). */

const AR_LOCALE = "ar-EG";
const SHOP_TIMEZONE = "Africa/Cairo";

export const DEFAULT_CURRENCY = "ج.م";

export function formatNumber(value: number | undefined | null, fractionDigits = 0): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "٠";
  return new Intl.NumberFormat(AR_LOCALE, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(n);
}

export function formatMoney(value: number | undefined | null, currency = DEFAULT_CURRENCY): string {
  const n = Number(value ?? 0);
  const formatted = new Intl.NumberFormat(AR_LOCALE, {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
  return `${formatted} ${currency}`;
}

/** صيغة مبسّطة بأرقام لاتينية تُستخدم داخل المستندات المطبوعة الضيقة. */
export function formatMoneyPlain(value: number | undefined | null, currency = DEFAULT_CURRENCY): string {
  const n = Number(value ?? 0);
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
  return `${formatted} ${currency}`;
}

function toDate(value: string | number | Date | { seconds?: number; _seconds?: number } | undefined | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "object") {
    const seconds = Number(value.seconds ?? value._seconds ?? NaN);
    if (Number.isFinite(seconds)) {
      const date = new Date(seconds * 1000);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | number | Date | undefined | null): string {
  const date = toDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(AR_LOCALE, {
    timeZone: SHOP_TIMEZONE,
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function formatShortDate(value: string | number | Date | undefined | null): string {
  const date = toDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(AR_LOCALE, {
    timeZone: SHOP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatTime(value: string | number | Date | { seconds?: number; _seconds?: number } | undefined | null): string {
  const date = toDate(value);
  if (!date) return "—";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SHOP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour24 = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const suffix = hour24 < 12 ? "ص" : "م";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

export function formatDateTime(value: string | number | Date | undefined | null): string {
  const date = toDate(value);
  if (!date) return "—";
  return `${formatShortDate(date)} - ${formatTime(date)}`;
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.34524],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

export function formatRelative(value: string | number | Date | undefined | null): string {
  const date = toDate(value);
  if (!date) return "—";
  const formatter = new Intl.RelativeTimeFormat(AR_LOCALE, { numeric: "auto" });
  let duration = (date.getTime() - Date.now()) / 1000;
  for (const [unit, amount] of RELATIVE_UNITS) {
    if (Math.abs(duration) < amount) {
      return formatter.format(Math.round(duration), unit);
    }
    duration /= amount;
  }
  return formatDate(date);
}

/** تحويل الأرقام العربية/الفارسية المدخلة إلى أرقام لاتينية قبل المعالجة. */
export function normalizeDigits(input: string): string {
  const arabic = "٠١٢٣٤٥٦٧٨٩";
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  return input.replace(/[٠-٩۰-۹]/g, (char) => {
    const arabicIndex = arabic.indexOf(char);
    if (arabicIndex > -1) return String(arabicIndex);
    return String(persian.indexOf(char));
  });
}

export function parseAmount(input: string | number | undefined | null): number {
  if (typeof input === "number") return Number.isFinite(input) ? input : 0;
  if (!input) return 0;
  const normalized = normalizeDigits(String(input)).replace(/[^\d.-]/g, "");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : 0;
}

export function pluralizeAr(count: number, one: string, two: string, few: string, many: string): string {
  if (count === 1) return one;
  if (count === 2) return two;
  if (count % 100 >= 3 && count % 100 <= 10) return few;
  return many;
}

export function formatHeldDays(days: number): string {
  const n = Math.max(0, Math.floor(days));
  if (n === 0) return "أقل من يوم";
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  return `${formatNumber(n)} ${pluralizeAr(n, "يوم", "يومين", "أيام", "يومًا")}`;
}

/**
 * مقاس الشاشة كما سُجّل عند استلام الجهاز (حقل "المقاس").
 * رقم فقط مثل 32 أو ٤٣ يظهر "32 بوصة"؛ أي نص آخر يظهر كما هو؛ وبدون مقاس يرجع نص فاضي.
 */
export function formatDeviceSize(size: string | undefined | null): string {
  const raw = String(size ?? "").trim();
  if (!raw) return "";
  const latin = raw.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
  if (/^\d{2,3}(\.\d)?$/.test(latin)) return `${latin} بوصة`;
  return raw;
}
