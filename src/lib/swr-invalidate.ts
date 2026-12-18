/**
 * مفاتيح SWR اللي أرقامها بتتغيّر مع أي فاتورة/دفعة/مشتريات/إلغاء.
 * تُستخدم مع mutate العام عشان لوحة التحكم وأرصدة العملاء والموردين تتحدّث فورًا.
 */
const FINANCIAL_PREFIXES = [
  "/api/dashboard",
  "/api/invoices",
  "/api/payments",
  "/api/customers",
  "/api/repairs",
  "/api/purchases",
  "/api/suppliers",
  "/api/products",
  "/api/stock",
  "/api/reports",
];

export function isFinancialKey(key: unknown): boolean {
  return typeof key === "string" && FINANCIAL_PREFIXES.some((prefix) => key.startsWith(prefix));
}
