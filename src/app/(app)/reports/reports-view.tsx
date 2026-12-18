"use client";

import { ClipboardList, Download, FileSpreadsheet, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/feedback";
import { Card, PageHeader, StatCard, Tabs } from "@/components/ui/misc";
import { buildQuery, errorMessage, getFirebaseIdToken } from "@/lib/api-client";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";

type ReportType = "sales" | "profit" | "inventory" | "repairs" | "staff" | "customers";

interface ReportResponse {
  type: ReportType;
  period: { from: string; to: string };
  totals?: Record<string, number>;
  series?: Record<string, string | number>[];
  rows: Record<string, string | number | boolean>[];
}

const COLUMN_LABELS: Record<string, string> = {
  number: "الرقم",
  createdAt: "التاريخ",
  receivedAt: "تاريخ الاستلام",
  customerName: "العميل",
  createdByName: "الموظف",
  total: "الإجمالي",
  paid: "المدفوع",
  remaining: "المتبقي",
  paymentMethod: "طريقة الدفع",
  cost: "التكلفة",
  profit: "الربح",
  code: "الرمز",
  name: "الاسم",
  category: "التصنيف",
  quantity: "الكمية",
  minQuantity: "الحد الأدنى",
  costPrice: "سعر التكلفة",
  salePrice: "سعر البيع",
  costValue: "قيمة المخزون",
  lowStock: "منخفض",
  deviceType: "نوع الجهاز",
  serviceName: "الخدمة",
  status: "الحالة",
  finalCost: "قيمة الصيانة",
  invoices: "عدد الفواتير",
  sales: "إجمالي المبيعات",
  repairs: "عمليات الصيانة",
  delivered: "عمليات التسليم",
};

const TOTALS_LABELS: Record<string, string> = {
  invoicesCount: "عدد الفواتير",
  totalSales: "إجمالي المبيعات",
  totalPaid: "إجمالي المدفوع",
  totalRemaining: "إجمالي المتبقي",
  salesTotal: "إجمالي المبيعات",
  salesCost: "إجمالي التكلفة",
  salesProfit: "ربح المبيعات",
  repairsIncome: "إيراد الصيانة",
  expensesTotal: "إجمالي المصروفات",
  netProfit: "صافي الربح",
  productsCount: "عدد المنتجات",
  totalQuantity: "إجمالي الكميات",
  inventoryCostValue: "قيمة المخزون بالتكلفة",
  inventorySaleValue: "قيمة المخزون بالبيع",
  lowStockCount: "منتجات منخفضة",
  total: "إجمالي الأجهزة",
  repaired: "تم الإصلاح",
  notRepaired: "لم يتم الإصلاح",
  ready: "جاهز للاستلام",
  delivered: "تم التسليم",
};

const MONEY_KEYS = new Set([
  "total",
  "paid",
  "remaining",
  "cost",
  "profit",
  "costPrice",
  "salePrice",
  "costValue",
  "finalCost",
  "sales",
  "totalSales",
  "totalPaid",
  "totalRemaining",
  "salesTotal",
  "salesCost",
  "salesProfit",
  "repairsIncome",
  "expensesTotal",
  "netProfit",
  "inventoryCostValue",
  "inventorySaleValue",
]);

const DATE_KEYS = new Set(["createdAt", "receivedAt"]);

function formatReportValue(column: string, value: string | number | boolean | undefined) {
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (DATE_KEYS.has(column)) return formatShortDate(String(value));
  if (MONEY_KEYS.has(column)) return formatMoney(Number(value));
  if (typeof value === "number") return formatNumber(value);
  return String(value ?? "—");
}

function todayIso(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export function ReportsView() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canFinancial = hasPermission("reports.financial");
  const canExport = hasPermission("reports.export");

  const [type, setType] = useState<ReportType>("sales");
  const [from, setFrom] = useState(todayIso(-29));
  const [to, setTo] = useState(todayIso());
  const [exporting, setExporting] = useState(false);

  const tabs = useMemo<{ key: ReportType; label: string }[]>(() => {
    const base: { key: ReportType; label: string }[] = [{ key: "sales", label: "المبيعات" }];
    if (canFinancial) {
      base.push({ key: "profit", label: "الأرباح" }, { key: "inventory", label: "المخزن" });
    }
    base.push(
      { key: "repairs", label: "الصيانة" },
      { key: "staff", label: "الموظفون" },
      { key: "customers", label: "العملاء" },
    );
    return base;
  }, [canFinancial]);

  const { data, error, isLoading, mutate } = useSWR<ReportResponse>(
    `/api/reports${buildQuery({ type, from, to })}`,
  );

  async function exportReport(format: "xlsx" | "csv") {
    setExporting(true);
    try {
      const token = await getFirebaseIdToken();
      const response = await fetch(`/api/reports/export${buildQuery({ type, from, to, format })}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(payload?.error?.message ?? "تعذّر تصدير التقرير.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `تقرير-${from}-${to}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("تم تجهيز ملف التقرير.");
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setExporting(false);
    }
  }

  const columns = data && data.rows.length > 0 ? Object.keys(data.rows[0]) : [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="التقارير"
        description={canFinancial ? "تقارير تشغيلية ومالية شاملة." : "تقارير تشغيلية."}
        icon={<ClipboardList className="size-5" aria-hidden />}
        actions={
          canExport ? (
            <>
              <Button
                variant="outline"
                loading={exporting}
                icon={<FileSpreadsheet className="size-4" aria-hidden />}
                onClick={() => void exportReport("xlsx")}
              >
                تصدير جدول
              </Button>
              <Button
                variant="outline"
                loading={exporting}
                icon={<Download className="size-4" aria-hidden />}
                onClick={() => void exportReport("csv")}
              >
                تصدير نصي
              </Button>
              <Button variant="secondary" icon={<Printer className="size-4" aria-hidden />} onClick={() => window.print()}>
                طباعة
              </Button>
            </>
          ) : null
        }
      />

      <Card>
        <Tabs tabs={tabs} active={type} onChange={setType} />
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:w-1/2">
          <TextInput label="من تاريخ" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <TextInput label="إلى تاريخ" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </div>
      </Card>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />
      ) : !data ? (
        <EmptyState message={EMPTY_MESSAGES.generic} />
      ) : (
        <>
          {data.totals ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Object.entries(data.totals).map(([key, value]) => (
                <StatCard
                  key={key}
                  label={TOTALS_LABELS[key] ?? key}
                  value={MONEY_KEYS.has(key) ? formatMoney(value) : formatNumber(value)}
                  tone={key === "netProfit" || key === "salesProfit" ? "success" : "brand"}
                />
              ))}
            </div>
          ) : null}

          {data.series && data.series.length > 0 && type === "sales" ? (
            <Card title="حركة المبيعات اليومية">
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#6b7488" }} tickFormatter={(value: string) => value.slice(5)} />
                    <YAxis tick={{ fontSize: 11, fill: "#6b7488" }} width={60} />
                    <Tooltip
                      labelFormatter={(value) => formatShortDate(String(value))}
                      formatter={(value) => [formatMoney(Number(value)), "المبيعات"]}
                      contentStyle={{ direction: "rtl", fontFamily: "inherit", borderRadius: 12 }}
                    />
                    <Bar dataKey="total" fill="#1d34da" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          ) : null}

          <Card title="تفاصيل التقرير" padded={false}>
            {data.rows.length === 0 ? (
              <EmptyState message={EMPTY_MESSAGES.generic} description="جرّب تغيير الفترة الزمنية." />
            ) : (
              <>
              <ul className="divide-y divide-ink-100 lg:hidden">
                {data.rows.slice(0, 200).map((row, index) => (
                  <li key={index} className="px-4 py-3">
                    <div className="grid gap-1.5">
                      {columns.slice(0, 6).map((column) => (
                        <div key={column} className="flex items-start justify-between gap-3 text-sm">
                          <span className="shrink-0 text-xs font-semibold text-ink-500">
                            {COLUMN_LABELS[column] ?? column}
                          </span>
                          <span className="text-end font-medium text-ink-800">
                            {formatReportValue(column, row[column])}
                          </span>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-ink-200 bg-ink-50 text-ink-600">
                      {columns.map((column) => (
                        <th key={column} className="whitespace-nowrap px-4 py-2.5 text-start font-semibold">
                          {COLUMN_LABELS[column] ?? column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.slice(0, 200).map((row, index) => (
                      <tr key={index} className="border-b border-ink-100 last:border-0">
                        {columns.map((column) => (
                          <td key={column} className="whitespace-nowrap px-4 py-2.5 text-ink-700">
                            {formatReportValue(column, row[column])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.rows.length > 200 ? (
                <p className="px-4 py-3 text-center text-xs text-ink-500">
                  يتم عرض أول ٢٠٠ سجل. استخدم التصدير للاطلاع على البيانات كاملة.
                </p>
              ) : null}
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
