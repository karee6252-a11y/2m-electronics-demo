import "server-only";

import { can } from "@/lib/permissions";
import { MAX_REPORT_RANGE_DAYS } from "@/lib/stats-math";
import type { Expense, Invoice, Product, Repair, SessionUser } from "@/lib/types";

import { col, docToPlain } from "./collections";
import { AppError } from "./http";
import { dateRange } from "./query";

export type ReportType = "sales" | "profit" | "inventory" | "repairs" | "staff" | "customers";

const ROW_LIMIT = 500;
const INVENTORY_LIMIT = 500;

export const REPORT_LABELS: Record<ReportType, string> = {
  sales: "تقرير المبيعات",
  profit: "تقرير الأرباح",
  inventory: "تقرير المخزن",
  repairs: "تقرير الصيانة",
  staff: "تقرير الموظفين",
  customers: "تقرير العملاء",
};

/** أسماء الأعمدة عند التصدير، كلها بالعربية. */
export const REPORT_COLUMNS: Record<ReportType, { key: string; header: string }[]> = {
  sales: [
    { key: "number", header: "رقم الفاتورة" },
    { key: "createdAt", header: "التاريخ" },
    { key: "customerName", header: "العميل" },
    { key: "createdByName", header: "الموظف" },
    { key: "total", header: "الإجمالي" },
    { key: "paid", header: "المدفوع" },
    { key: "remaining", header: "المتبقي" },
    { key: "paymentMethod", header: "طريقة الدفع" },
  ],
  profit: [
    { key: "number", header: "رقم الفاتورة" },
    { key: "createdAt", header: "التاريخ" },
    { key: "total", header: "إجمالي البيع" },
    { key: "cost", header: "إجمالي التكلفة" },
    { key: "profit", header: "الربح" },
  ],
  inventory: [
    { key: "code", header: "رمز المنتج" },
    { key: "name", header: "اسم المنتج" },
    { key: "category", header: "التصنيف" },
    { key: "quantity", header: "الكمية الحالية" },
    { key: "minQuantity", header: "الحد الأدنى" },
    { key: "costPrice", header: "سعر التكلفة" },
    { key: "salePrice", header: "سعر البيع" },
    { key: "costValue", header: "قيمة المخزون بالتكلفة" },
  ],
  repairs: [
    { key: "number", header: "رقم العملية" },
    { key: "receivedAt", header: "تاريخ الاستلام" },
    { key: "customerName", header: "العميل" },
    { key: "deviceType", header: "نوع الجهاز" },
    { key: "serviceName", header: "الخدمة" },
    { key: "status", header: "الحالة" },
    { key: "finalCost", header: "قيمة الصيانة" },
    { key: "paid", header: "المدفوع" },
    { key: "remaining", header: "المتبقي" },
  ],
  staff: [
    { key: "name", header: "الموظف" },
    { key: "invoices", header: "عدد الفواتير" },
    { key: "sales", header: "إجمالي المبيعات" },
    { key: "repairs", header: "عمليات الصيانة" },
    { key: "delivered", header: "عمليات التسليم" },
  ],
  customers: [
    { key: "name", header: "العميل" },
    { key: "invoices", header: "عدد الفواتير" },
    { key: "total", header: "إجمالي المبيعات" },
  ],
};

const FINANCIAL_REPORTS = new Set<ReportType>(["profit", "inventory"]);

function sum(values: number[]): number {
  return values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0);
}

export interface ReportResult {
  type: ReportType;
  period: { from: string; to: string };
  totals?: Record<string, number>;
  series?: Record<string, unknown>[];
  rows: Record<string, unknown>[];
}

export async function buildReport(
  user: SessionUser,
  type: ReportType,
  from?: string,
  to?: string,
): Promise<ReportResult> {
  if (!can(user.role, "reports.operational")) throw new AppError("FORBIDDEN");
  if (FINANCIAL_REPORTS.has(type) && !can(user.role, "reports.financial")) {
    throw new AppError("FORBIDDEN", "التقارير المالية متاحة للمدير فقط.");
  }

  const { start, end } = dateRange(from, to);
  const spanDays = Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (spanDays > MAX_REPORT_RANGE_DAYS) {
    throw new AppError(
      "VALIDATION",
      `مدة التقرير طويلة جدًا. الحد الأقصى ${MAX_REPORT_RANGE_DAYS} يومًا في الطلب الواحد.`,
    );
  }
  const period = { from: start.toISOString(), to: end.toISOString() };

  if (type === "inventory") {
    const snapshot = await col.products().where("archived", "==", false).orderBy("name").limit(INVENTORY_LIMIT).get();
    const products = snapshot.docs.map((doc) => docToPlain<Product>(doc));
    return {
      type,
      period,
      totals: {
        productsCount: products.length,
        totalQuantity: sum(products.map((product) => product.quantity)),
        inventoryCostValue: sum(products.map((product) => (product.costPrice ?? 0) * product.quantity)),
        inventorySaleValue: sum(products.map((product) => product.salePrice * product.quantity)),
        lowStockCount: products.filter((p) => p.minQuantity > 0 && p.quantity <= p.minQuantity).length,
        capped: snapshot.size >= INVENTORY_LIMIT ? 1 : 0,
      },
      rows: products.map((product) => ({
        code: product.code,
        name: product.name,
        category: product.category ?? "",
        quantity: product.quantity,
        minQuantity: product.minQuantity,
        costPrice: product.costPrice ?? 0,
        salePrice: product.salePrice,
        costValue: (product.costPrice ?? 0) * product.quantity,
        lowStock: product.minQuantity > 0 && product.quantity <= product.minQuantity,
      })),
    };
  }

  const invoicesSnapshot = await col
    .invoices()
    .where("createdAt", ">=", start)
    .where("createdAt", "<=", end)
    .orderBy("createdAt", "desc")
    .limit(ROW_LIMIT)
    .get();
  const invoices = invoicesSnapshot.docs
    .map((doc) => docToPlain<Invoice>(doc))
    .filter((invoice) => invoice.status !== "ملغاة");

  if (type === "sales") {
    const daily = new Map<string, { total: number; count: number }>();
    for (const invoice of invoices) {
      const day = new Date(invoice.createdAt).toISOString().slice(0, 10);
      const entry = daily.get(day) ?? { total: 0, count: 0 };
      entry.total += invoice.total;
      entry.count += 1;
      daily.set(day, entry);
    }
    return {
      type,
      period,
      totals: {
        invoicesCount: invoices.length,
        totalSales: sum(invoices.map((invoice) => invoice.total)),
        totalPaid: sum(invoices.map((invoice) => invoice.paid)),
        totalRemaining: sum(invoices.map((invoice) => invoice.remaining)),
        capped: invoicesSnapshot.size >= ROW_LIMIT ? 1 : 0,
      },
      series: Array.from(daily.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([day, entry]) => ({ day, total: entry.total, count: entry.count })),
      rows: invoices.map((invoice) => ({
        number: invoice.number,
        createdAt: invoice.createdAt,
        customerName: invoice.customerName,
        createdByName: invoice.createdByName,
        total: invoice.total,
        paid: invoice.paid,
        remaining: invoice.remaining,
        paymentMethod: invoice.paymentMethod,
      })),
    };
  }

  if (type === "profit") {
    const [expensesSnapshot, repairsSnapshot] = await Promise.all([
      col.expenses().where("at", ">=", start).where("at", "<=", end).limit(ROW_LIMIT).get(),
      col.repairs().where("deliveredAt", ">=", start).where("deliveredAt", "<=", end).limit(ROW_LIMIT).get(),
    ]);
    const expenses = expensesSnapshot.docs.map((doc) => docToPlain<Expense>(doc));
    const repairs = repairsSnapshot.docs.map((doc) => docToPlain<Repair>(doc)).filter((repair) => repair.status !== "ملغي");

    const salesTotal = sum(invoices.map((invoice) => invoice.total));
    const salesCost = sum(invoices.map((invoice) => invoice.totalCost ?? 0));
    const repairsIncome = sum(repairs.map((repair) => repair.paid ?? 0));
    const expensesTotal = sum(expenses.map((expense) => expense.amount));

    return {
      type,
      period,
      totals: {
        salesTotal,
        salesCost,
        salesProfit: salesTotal - salesCost,
        repairsIncome,
        expensesTotal,
        netProfit: salesTotal - salesCost + repairsIncome - expensesTotal,
        capped: invoicesSnapshot.size >= ROW_LIMIT ? 1 : 0,
      },
      rows: invoices.map((invoice) => ({
        number: invoice.number,
        createdAt: invoice.createdAt,
        total: invoice.total,
        cost: invoice.totalCost ?? 0,
        profit: (invoice.total ?? 0) - (invoice.totalCost ?? 0),
      })),
    };
  }

  if (type === "staff") {
    const repairsSnapshot = await col
      .repairs()
      .where("receivedAt", ">=", start)
      .where("receivedAt", "<=", end)
      .limit(ROW_LIMIT)
      .get();
    const repairs = repairsSnapshot.docs.map((doc) => docToPlain<Repair>(doc)).filter((repair) => repair.status !== "ملغي");

    const staff = new Map<string, { invoices: number; sales: number; repairs: number; delivered: number }>();
    const ensure = (name: string) => {
      if (!staff.has(name)) staff.set(name, { invoices: 0, sales: 0, repairs: 0, delivered: 0 });
      return staff.get(name)!;
    };
    for (const invoice of invoices) {
      const entry = ensure(invoice.createdByName);
      entry.invoices += 1;
      entry.sales += invoice.total;
    }
    for (const repair of repairs) {
      ensure(repair.receivedByName).repairs += 1;
      if (repair.deliveredByName) ensure(repair.deliveredByName).delivered += 1;
    }

    return {
      type,
      period,
      rows: Array.from(staff.entries()).map(([name, entry]) => ({ name, ...entry })),
    };
  }

  if (type === "repairs") {
    const repairsSnapshot = await col
      .repairs()
      .where("receivedAt", ">=", start)
      .where("receivedAt", "<=", end)
      .orderBy("receivedAt", "desc")
      .limit(ROW_LIMIT)
      .get();
    const repairs = repairsSnapshot.docs.map((doc) => docToPlain<Repair>(doc)).filter((repair) => repair.status !== "ملغي");
    const byStatus = new Map<string, number>();
    for (const repair of repairs) byStatus.set(repair.status, (byStatus.get(repair.status) ?? 0) + 1);

    return {
      type,
      period,
      totals: {
        total: repairs.length,
        repaired: byStatus.get("تم الإصلاح") ?? 0,
        notRepaired: byStatus.get("لم يتم الإصلاح") ?? 0,
        ready: byStatus.get("جاهز للاستلام") ?? 0,
        delivered: (byStatus.get("تم التسليم") ?? 0) + (byStatus.get("تم التسليم للعميل") ?? 0),
        capped: repairsSnapshot.size >= ROW_LIMIT ? 1 : 0,
      },
      series: Array.from(byStatus.entries()).map(([status, count]) => ({ status, count })),
      rows: repairs.map((repair) => ({
        number: repair.number,
        receivedAt: repair.receivedAt,
        customerName: repair.customerName,
        deviceType: repair.device?.deviceType ?? "",
        serviceName: repair.serviceName ?? "",
        status: repair.status,
        finalCost: repair.finalCost,
        paid: repair.paid,
        remaining: Math.max(0, (repair.finalCost ?? repair.estimatedCost ?? 0) - (repair.discount ?? 0) - (repair.paid ?? 0)),
      })),
    };
  }

  const byCustomer = new Map<string, { name: string; invoices: number; total: number }>();
  for (const invoice of invoices) {
    const key = invoice.customerId ?? invoice.customerName;
    const entry = byCustomer.get(key) ?? { name: invoice.customerName, invoices: 0, total: 0 };
    entry.invoices += 1;
    entry.total += invoice.total;
    byCustomer.set(key, entry);
  }

  return {
    type,
    period,
    rows: Array.from(byCustomer.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 200),
  };
}
