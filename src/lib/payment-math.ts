/**
 * دوال خالصة لحساب العربون والمدفوع والمتبقي — قابلة للاختبار بدون Firestore.
 *
 * القاعدة: العربون جزء من "إجمالي المدفوع" وليس مبلغًا منفصلًا.
 * أي تغيير في العربون أثناء تعديل العملية ينعكس على المدفوع بنفس الفرق،
 * حتى لا يظهر العربون كمبلغ متبقٍّ بعد سداد باقي الحساب.
 */

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export interface RepairMoneyState {
  deposit?: number;
  paid?: number;
}

export interface RepairMoneyInput {
  deposit?: number;
  paid?: number;
}

export function reconcileDepositAndPaid(
  current: RepairMoneyState,
  input: RepairMoneyInput,
): { deposit: number; paid: number; paidDelta: number } {
  const currentDeposit = money(current.deposit);
  const currentPaid = Math.max(money(current.paid), currentDeposit);
  const deposit = input.deposit === undefined ? currentDeposit : money(input.deposit);

  const paidExplicitlyChanged = input.paid !== undefined && money(input.paid) !== money(current.paid);
  let paid = paidExplicitlyChanged ? money(input.paid) : currentPaid + (deposit - currentDeposit);

  // المدفوع لا يقل أبدًا عن العربون المسجّل.
  paid = Math.max(paid, deposit, 0);
  return { deposit, paid, paidDelta: paid - currentPaid };
}

export function remainingAfter(total: number, discount: number, paid: number): number {
  return Math.max(0, money(total) - money(discount) - money(paid));
}
