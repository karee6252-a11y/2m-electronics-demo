/** رسالة ودّية أسفل فاتورة البيع — بدل نص "لا استرجاع أو استبدال بعد ١٤ يومًا" القديم. */
export const SALE_FRIENDLY_MESSAGE = "سعداء باختياركم لنا، ونتمنى نشوفكم دايمًا.";

/** نص شروط البيع القديم المحفوظ في الإعدادات (منع الاسترجاع/الاستبدال بعد ١٤ يومًا). */
export function isLegacyNoReturnTerms(text: string | undefined | null): boolean {
  const value = String(text ?? "");
  return /(استرجاع|استبدال|إرجاع|ارجاع)/.test(value) && /(١٤|14)/.test(value);
}
