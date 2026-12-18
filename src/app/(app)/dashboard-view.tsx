"use client";

import {
  AlertTriangle,
  Bell,
  CircleDollarSign,
  Clock,
  PackageCheck,
  Receipt,
  TrendingUp,
  Users,
  Warehouse,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import useSWR from "swr";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useAuth } from "@/components/providers/auth-provider";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Badge, Card, PageHeader, StatCard } from "@/components/ui/misc";
import { errorMessage } from "@/lib/api-client";
import { formatMoney, formatNumber, formatRelative, formatShortDate, formatTime } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { dayKeyFromDate, startOfNextBusinessDay } from "@/lib/stats-math";

interface SharedDashboard {
  role: "admin" | "sales";
  /** يوم العمل (YYYY-MM-DD بتوقيت القاهرة) اللي الأرقام دي بتاعته */
  businessDay?: string;
  todaySalesTotal: number;
  todayInvoicesCount: number;
  myTodayInvoicesCount: number;
  myTodaySalesTotal: number;
  activeRepairsCount: number;
  readyRepairsCount: number;
  todayRepairsCount: number;
  overdueRepairsCount: number;
  heldOverdueCount?: number;
  readyRepairs: { id: string; number: string; customerName: string; deviceType: string; remaining: number }[];
  recentInvoices: {
    id: string;
    number: string;
    customerName: string;
    total: number;
    createdAt: string;
    createdByName: string;
  }[];
  notifications: { id: string; title: string; body: string; createdAt: string; link?: string }[];
  recentCustomers?: { id: string; name: string; phone: string }[];
  monthSalesTotal?: number;
  monthInvoicesCount?: number;
  monthCost?: number;
  monthProfit?: number;
  repairsRevenue?: number;
  inventoryValue?: number;
  lowStock?: { id: string; name: string; quantity: number; minQuantity: number }[];
  lowStockCount?: number;
  salesByEmployee?: { name: string; value: number }[];
  topProducts?: { name: string; value: number }[];
  topServices?: { name: string; value: number }[];
  paymentMethods?: { name: string; value: number }[];
  dailySales?: { day: string; value: number }[];
  recentAudit?: { id: string; userName: string; action: string; entityType: string; entityLabel?: string; at: string }[];
}

const CHART_COLORS = ["#1d34da", "#5f5cf8", "#7d84ff", "#a2aeff", "#c6cfff", "#2f3fee"];

export function DashboardView() {
  const { user } = useAuth();
  const { data, error, isLoading, mutate } = useSWR<SharedDashboard>("/api/dashboard", {
    // لوحة التحكم تتحدّث لما الصفحة ترجع قدّام المستخدم، عشان ما تفضلش أرقام قديمة.
    revalidateOnFocus: true,
    revalidateOnMount: true,
    dedupingInterval: 2000,
  });
  const businessDay = data?.businessDay;

  // عند نص الليل بتوقيت المحل نعيد التحميل فورًا، ولما الجهاز يصحى من الخمول
  // نتأكد إن اليوم المعروض هو يوم النهارده.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      const wait = Math.max(1000, startOfNextBusinessDay().getTime() - Date.now() + 1500);
      timer = setTimeout(() => {
        void mutate();
        schedule();
      }, Math.min(wait, 6 * 60 * 60 * 1000));
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (businessDay && businessDay !== dayKeyFromDate()) void mutate();
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [businessDay, mutate]);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data) return <ErrorState message={EMPTY_MESSAGES.generic} />;

  const isAdmin = data.role === "admin";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={`أهلًا بك، ${user?.name ?? ""}`}
        description={isAdmin ? "نظرة عامة على أداء المركز اليوم وهذا الشهر." : "ملخص عمليات اليوم."}
      />

      {(data.heldOverdueCount ?? 0) > 0 ? (
        <Link
          href="/device-alerts"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 transition hover:bg-rose-100"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            <span className="block font-bold">
              {formatNumber(data.heldOverdueCount ?? 0)} جهاز خلصت صيانته وبقاله 15 يوم أو أكثر
            </span>
            <span className="block text-sm text-rose-700">اضغط لفتح تنبيهات الأجهزة ومتابعة التسليم.</span>
          </span>
        </Link>
      ) : null}

      {/* بطاقات سريعة */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={isAdmin ? "مبيعات اليوم" : "مبيعاتي اليوم"}
          value={formatMoney(isAdmin ? data.todaySalesTotal : data.myTodaySalesTotal)}
          hint={`${formatNumber(isAdmin ? data.todayInvoicesCount : data.myTodayInvoicesCount)} فاتورة`}
          icon={<Receipt className="size-5" aria-hidden />}
          tone="brand"
        />
        <StatCard
          label="أجهزة في الصيانة"
          value={formatNumber(data.activeRepairsCount)}
          hint={`${formatNumber(data.todayRepairsCount)} جهاز اليوم`}
          icon={<Wrench className="size-5" aria-hidden />}
          tone="info"
        />
        <StatCard
          label="جاهزة للاستلام"
          value={formatNumber(data.readyRepairsCount)}
          hint="بانتظار تسليم العميل"
          icon={<PackageCheck className="size-5" aria-hidden />}
          tone="success"
        />
        <StatCard
          label="أجهزة متأخرة"
          value={formatNumber(data.overdueRepairsCount)}
          hint="تجاوزت موعد التسليم"
          icon={<Clock className="size-5" aria-hidden />}
          tone={data.overdueRepairsCount > 0 ? "danger" : "neutral"}
        />
      </div>

      {isAdmin ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="مبيعات الشهر"
            value={formatMoney(data.monthSalesTotal ?? 0)}
            hint={`${formatNumber(data.monthInvoicesCount ?? 0)} فاتورة`}
            icon={<TrendingUp className="size-5" aria-hidden />}
            tone="brand"
          />
          <StatCard
            label="تكلفة المبيعات"
            value={formatMoney(data.monthCost ?? 0)}
            icon={<CircleDollarSign className="size-5" aria-hidden />}
            tone="warning"
          />
          <StatCard
            label="أرباح الشهر"
            value={formatMoney(data.monthProfit ?? 0)}
            hint={`إيراد صيانة: ${formatMoney(data.repairsRevenue ?? 0)}`}
            icon={<TrendingUp className="size-5" aria-hidden />}
            tone="success"
          />
          <StatCard
            label="قيمة المخزون"
            value={formatMoney(data.inventoryValue ?? 0)}
            hint={`${formatNumber(data.lowStockCount ?? 0)} منتج منخفض`}
            icon={<Warehouse className="size-5" aria-hidden />}
            tone="purple"
          />
        </div>
      ) : null}

      {isAdmin ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="المبيعات خلال الشهر" className="lg:col-span-2">
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.dailySales ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" />
                  <XAxis
                    dataKey="day"
                    tickFormatter={(value: string) => value.slice(8)}
                    tick={{ fontSize: 11, fill: "#6b7488" }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#6b7488" }} width={60} />
                  <Tooltip
                    labelFormatter={(value) => formatShortDate(String(value))}
                    formatter={(value) => [formatMoney(Number(value)), "المبيعات"]}
                    contentStyle={{ direction: "rtl", fontFamily: "inherit", borderRadius: 12 }}
                  />
                  <Line type="monotone" dataKey="value" stroke="#1d34da" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="طرق الدفع">
            {(data.paymentMethods ?? []).length === 0 ? (
              <p className="py-10 text-center text-sm text-ink-500">{EMPTY_MESSAGES.generic}</p>
            ) : (
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.paymentMethods}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={50}
                      outerRadius={85}
                      paddingAngle={3}
                    >
                      {(data.paymentMethods ?? []).map((entry, index) => (
                        <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Legend
                      formatter={(value: string) => <span style={{ fontFamily: "inherit" }}>{value}</span>}
                    />
                    <Tooltip
                      formatter={(value) => formatMoney(Number(value))}
                      contentStyle={{ direction: "rtl", fontFamily: "inherit", borderRadius: 12 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {isAdmin ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="المبيعات حسب الموظف">
            <ChartList data={data.salesByEmployee ?? []} money />
          </Card>
          <Card title="أكثر المنتجات مبيعًا">
            <ChartList data={data.topProducts ?? []} suffix="قطعة" />
          </Card>
          <Card title="أكثر الخدمات طلبًا">
            <ChartList data={data.topServices ?? []} suffix="عملية" />
          </Card>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="أجهزة جاهزة للاستلام" padded={false}>
          {data.readyRepairs.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink-500">لا توجد أجهزة جاهزة للاستلام حاليًا.</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {data.readyRepairs.map((repair) => (
                <li key={repair.id}>
                  <Link
                    href={`/repairs/${repair.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-brand-50/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-ink-800">{repair.number}</span>
                      <span className="block truncate text-xs text-ink-500">
                        {repair.customerName} — {repair.deviceType}
                      </span>
                    </span>
                    {repair.remaining > 0 ? (
                      <Badge tone="warning">متبقي {formatMoney(repair.remaining)}</Badge>
                    ) : (
                      <Badge tone="success">مسدّد</Badge>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="آخر العمليات" padded={false}>
          {data.recentInvoices.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink-500">لا توجد فواتير اليوم.</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {data.recentInvoices.map((invoice) => (
                <li key={invoice.id}>
                  <Link
                    href={`/sales/${invoice.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-brand-50/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-ink-800">{invoice.number}</span>
                      <span className="block truncate text-xs text-ink-500">
                        {invoice.customerName} — {invoice.createdByName} — {formatTime(invoice.createdAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold text-brand-700">{formatMoney(invoice.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {isAdmin ? (
          <Card title="منتجات منخفضة المخزون" padded={false}>
            {(data.lowStock ?? []).length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-ink-500">لا توجد منتجات منخفضة المخزون.</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {(data.lowStock ?? []).map((product) => (
                  <li key={product.id}>
                    <Link
                      href={`/products/${product.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-amber-50/60"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <AlertTriangle className="size-4 shrink-0 text-amber-500" aria-hidden />
                        <span className="truncate text-sm font-semibold text-ink-800">{product.name}</span>
                      </span>
                      <span className="shrink-0 text-xs font-bold text-amber-700">
                        {formatNumber(product.quantity)} / الحد الأدنى {formatNumber(product.minQuantity)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : (
          <Card title="آخر العملاء" padded={false}>
            {(data.recentCustomers ?? []).length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-ink-500">{EMPTY_MESSAGES.customers}</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {(data.recentCustomers ?? []).map((customer) => (
                  <li key={customer.id}>
                    <Link
                      href={`/customers/${customer.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-brand-50/50"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Users className="size-4 shrink-0 text-ink-400" aria-hidden />
                        <span className="truncate text-sm font-semibold text-ink-800">{customer.name}</span>
                      </span>
                      <span className="shrink-0 text-xs text-ink-500" dir="ltr">
                        {customer.phone}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        <Card title="آخر الإشعارات" padded={false}>
          {data.notifications.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink-500">{EMPTY_MESSAGES.notifications}</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {data.notifications.map((notification) => (
                <li key={notification.id} className="flex items-start gap-3 px-4 py-3">
                  <Bell className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink-800">{notification.title}</span>
                    <span className="block text-xs text-ink-500">{notification.body}</span>
                    <span className="block text-[11px] text-ink-400">{formatRelative(notification.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {isAdmin && (data.recentAudit ?? []).length > 0 ? (
        <Card title="آخر ما تم في النظام" padded={false}>
          <ul className="divide-y divide-ink-100">
            {(data.recentAudit ?? []).map((log) => (
              <li key={log.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0 text-sm text-ink-700">
                  <span className="font-bold">{log.userName}</span> — {log.action}
                  {log.entityLabel ? ` (${log.entityLabel})` : ""}
                </span>
                <span className="shrink-0 text-xs text-ink-400">{formatRelative(log.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function ChartList({ data, money, suffix }: { data: { name: string; value: number }[]; money?: boolean; suffix?: string }) {
  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-ink-500">{EMPTY_MESSAGES.generic}</p>;
  }
  return (
    <div className="h-56 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11, fill: "#6b7488" }} />
          <YAxis
            type="category"
            dataKey="name"
            width={90}
            tick={{ fontSize: 11, fill: "#4c5468" }}
            orientation="right"
          />
          <Tooltip
            formatter={(value) => [
              money ? formatMoney(Number(value)) : `${formatNumber(Number(value))} ${suffix ?? ""}`,
              "",
            ]}
            contentStyle={{ direction: "rtl", fontFamily: "inherit", borderRadius: 12 }}
          />
          <Bar dataKey="value" fill="#1d34da" radius={[0, 6, 6, 0]} barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
