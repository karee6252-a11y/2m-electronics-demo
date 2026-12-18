/**
 * دوال خالصة لحسابات فاتورة المشتريات ورصيد المورد — قابلة للاختبار بدون Firestore.
 */

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function purchaseTotals(lines: { quantity: number; unitCost: number }[]) {
  let total = 0;
  let totalQuantity = 0;
  for (const line of lines) {
    total += num(line.quantity) * num(line.unitCost);
    totalQuantity += num(line.quantity);
  }
  return { total: round2(total), totalQuantity, itemsCount: lines.length };
}

/**
 * رصيد المورد بعد تطبيق فاتورة (sign = 1) أو عكسها عند الإلغاء (sign = -1).
 * المتبقي = إجمالي المشتريات - المدفوع، بنفس قاعدة شاشة الموردين.
 */
export function supplierBalanceAfter(
  supplier: { totalPurchases?: unknown; paid?: unknown },
  purchase: { total: number; paid: number },
  sign: 1 | -1 = 1,
) {
  const totalPurchases = Math.max(0, round2(num(supplier.totalPurchases) + sign * num(purchase.total)));
  const paid = Math.max(0, round2(num(supplier.paid) + sign * num(purchase.paid)));
  return { totalPurchases, paid, remaining: Math.max(0, round2(totalPurchases - paid)) };
}
