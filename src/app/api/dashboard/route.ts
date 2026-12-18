import type { AppNotification, AuditLog, Invoice, Repair } from "@/lib/types";
import { ACTIVE_REPAIR_STATUSES } from "@/lib/types";
import { countActiveRepairs, DASHBOARD_ACTIVE_REPAIRS_LIMIT } from "@/lib/dashboard-repairs";
import { isQuotaError } from "@/lib/quota";
import { requireUser } from "@/lib/server/auth";
import { col, docToPlain } from "@/lib/server/collections";
import { readDailyStats, reconcileDailySalesSafely } from "@/lib/server/daily-stats";
import { dayKeyFromDate, isActiveInvoice, summarizeActiveInvoices } from "@/lib/stats-math";
import { getHeldAlertsSummary } from "@/lib/server/held-alerts-summary";
import { handleRouteError, ok } from "@/lib/server/http";
import { ensureInventorySummary } from "@/lib/server/inventory-summary";
import { listNotificationDocs } from "@/lib/server/notifications";
import { withReadEstimate } from "@/lib/server/observability";
import { startOfToday } from "@/lib/server/query";
import { tripIfQuota } from "@/lib/server/quota-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** حد أعلى لفواتير اليوم اللي بتتقري — كفاية ليوم عمل كامل في المحل. */
const TODAY_INVOICES_SCAN_LIMIT = 300;

/**
 * لوحة التحكم تقرأ ملخصات صغيرة + قوائم محدودة.
 * لا تمسح شهرًا كاملًا من الفواتير لحساب أرقام اليوم.
 */
export async function GET(request: Request) {
  return withReadEstimate("/api/dashboard", 25, async () => {
    try {
      const user = await requireUser(request);
      const isAdmin = user.role === "admin";
      // اليوم بتوقيت المحل (القاهرة): يبدأ من نص الليل المحلي، مش من توقيت الخادم.
      const today = startOfToday();
      const todayKey = dayKeyFromDate();

      const [
        daily,
        held,
        inventory,
        activeRepairs,
        readyRepairs,
        todayInvoices,
        todayRepairs,
        notifications,
        overdueProbe,
      ] = await Promise.all([
        readDailyStats(todayKey),
        getHeldAlertsSummary(),
        isAdmin ? ensureInventorySummary().catch(() => null) : Promise.resolve(null),
        col
          .repairs()
          .where("status", "in", [...ACTIVE_REPAIR_STATUSES])
          .orderBy("receivedAt", "desc")
          .limit(DASHBOARD_ACTIVE_REPAIRS_LIMIT)
          .get(),
        col.repairs().where("status", "==", "جاهز للاستلام").orderBy("receivedAt", "desc").limit(8).get(),
        col
          .invoices()
          .where("createdAt", ">=", today)
          .orderBy("createdAt", "desc")
          .limit(TODAY_INVOICES_SCAN_LIMIT)
          .get(),
        col.repairs().where("receivedAt", ">=", today).orderBy("receivedAt", "desc").limit(12).get(),
        listNotificationDocs(user.role, 6),
        col
          .repairs()
          .where("status", "in", ["تم الإصلاح", "جاهز للاستلام"])
          .orderBy("receivedAt", "desc")
          .limit(20)
          .get()
          .catch(() => null),
      ]);

      const allTodayInvoices = todayInvoices.docs.map((doc) => docToPlain<Invoice>(doc));
      // الفواتير الملغاة/المحذوفة لا تدخل في مبيعات اليوم ولا عدد فواتيره.
      const invoices = allTodayInvoices.filter(isActiveInvoice);
      const myTodayInvoices = invoices.filter((invoice) => invoice.createdByUid === user.uid);

      const stats = daily.stats;
      // لو كل فواتير اليوم اتقرت، الأرقام تتحسب منها مباشرة (مصدر الحقيقة)،
      // ونصحّح مستند الإحصاء لو كان شايل فواتير ملغاة من قبل الإصلاح ده.
      const scannedAllToday = todayInvoices.size < TODAY_INVOICES_SCAN_LIMIT;
      const actual = summarizeActiveInvoices(allTodayInvoices);
      if (
        scannedAllToday &&
        daily.initialized &&
        (Math.abs(stats.salesTotal - actual.salesTotal) > 0.009 || stats.salesCount !== actual.salesCount)
      ) {
        await reconcileDailySalesSafely(todayKey, actual);
      }
      const todaySalesTotal = scannedAllToday || !daily.initialized ? actual.salesTotal : stats.salesTotal;
      const todayInvoicesCount = scannedAllToday || !daily.initialized ? actual.salesCount : stats.salesCount;
      const todayRepairsCount = daily.initialized ? stats.repairsReceived : todayRepairs.size;

      const now = Date.now();
      let overdueRepairsCount = 0;
      if (overdueProbe) {
        overdueRepairsCount = overdueProbe.docs
          .map((doc) => docToPlain<Repair>(doc))
          .filter((repair) => repair.expectedDeliveryAt && new Date(repair.expectedDeliveryAt).getTime() < now).length;
      }

      const heldOverdueCount = held.initialized ? held.overdueCount : 0;
      const activeRepairsCount = countActiveRepairs(
        activeRepairs.docs.map((doc) => ({
          status: String(doc.get("status") ?? ""),
          archived: Boolean(doc.get("archived")),
        })),
      );

      const shared = {
        businessDay: todayKey,
        todaySalesTotal,
        todayInvoicesCount,
        myTodayInvoicesCount: myTodayInvoices.length,
        myTodaySalesTotal: myTodayInvoices.reduce((sum, row) => sum + row.total, 0),
        activeRepairsCount,
        readyRepairsCount: readyRepairs.size,
        todayRepairsCount,
        overdueRepairsCount,
        heldOverdueCount,
        statsInitialized: daily.initialized,
        heldAlertsInitialized: held.initialized,
        readyRepairs: readyRepairs.docs.map((doc) => {
          const repair = docToPlain<Repair>(doc);
          return {
            id: repair.id,
            number: repair.number,
            customerName: repair.customerName,
            deviceType: repair.device?.deviceType ?? "",
            remaining: repair.remaining,
          };
        }),
        recentInvoices: invoices.slice(0, 8).map((invoice) => ({
          id: invoice.id,
          number: invoice.number,
          customerName: invoice.customerName,
          total: invoice.total,
          createdAt: invoice.createdAt,
          createdByName: invoice.createdByName,
        })),
        notifications: notifications.map((doc) => {
          const item = docToPlain<AppNotification>(doc);
          return { id: item.id, title: item.title, body: item.body, createdAt: item.createdAt, link: item.link };
        }),
      };

      if (!isAdmin) {
        const recentCustomers = await col.customers().orderBy("createdAt", "desc").limit(6).get();
        return ok({
          role: "sales",
          ...shared,
          recentCustomers: recentCustomers.docs.map((doc) => ({
            id: doc.id,
            name: String(doc.get("name") ?? ""),
            phone: String(doc.get("phone") ?? ""),
          })),
        });
      }

      const recentAudit = await col.auditLogs().orderBy("at", "desc").limit(5).get();
      const monthKeyPrefix = todayKey.slice(0, 7);
      // ملخص الشهر من مستندات dailyStats لآخر ~31 يومًا كحد أقصى — ليس مسح فواتير.
      const monthDocs = await col.dailyStats().orderBy("dayKey", "desc").limit(31).get().catch(() => null);
      let monthSalesTotal = 0;
      let monthInvoicesCount = 0;
      let monthCost = 0;
      let repairsRevenue = 0;
      let expensesTotal = 0;
      const dailySales: { day: string; value: number }[] = [];
      const byEmployee = new Map<string, number>();
      const byPayment = new Map<string, number>();
      if (monthDocs) {
        for (const doc of monthDocs.docs) {
          const key = String(doc.get("dayKey") ?? doc.id);
          if (!key.startsWith(monthKeyPrefix)) continue;
          const salesTotal = Number(doc.get("salesTotal") ?? 0);
          monthSalesTotal += salesTotal;
          monthInvoicesCount += Number(doc.get("salesCount") ?? 0);
          monthCost += Number(doc.get("salesCost") ?? 0);
          repairsRevenue += Number(doc.get("repairsRevenue") ?? 0);
          expensesTotal += Number(doc.get("expensesTotal") ?? 0);
          dailySales.push({ day: key, value: salesTotal });
          const employees = (doc.get("byEmployee") ?? {}) as Record<string, number>;
          for (const [name, value] of Object.entries(employees)) {
            byEmployee.set(name, (byEmployee.get(name) ?? 0) + Number(value || 0));
          }
          const payments = (doc.get("byPayment") ?? {}) as Record<string, number>;
          for (const [name, value] of Object.entries(payments)) {
            byPayment.set(name, (byPayment.get(name) ?? 0) + Number(value || 0));
          }
        }
        dailySales.sort((a, b) => a.day.localeCompare(b.day));
      }

      const topEntries = (map: Map<string, number>, limit: number) =>
        Array.from(map.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, limit)
          .map(([name, value]) => ({ name, value }));

      return ok({
        role: "admin",
        ...shared,
        monthSalesTotal,
        monthInvoicesCount,
        monthCost,
        monthProfit: monthSalesTotal - monthCost,
        repairsRevenue,
        expensesTotal,
        inventoryValue: inventory?.costValue ?? 0,
        lowStock: [],
        lowStockCount: inventory?.lowStockCount ?? 0,
        inventoryApproximate: inventory?.approximate ?? true,
        salesByEmployee: topEntries(byEmployee, 8),
        topProducts: [],
        topServices: [],
        paymentMethods: topEntries(byPayment, 6),
        dailySales,
        recentAudit: recentAudit.docs.map((doc) => {
          const log = docToPlain<AuditLog>(doc);
          return {
            id: log.id,
            userName: log.userName,
            action: log.action,
            entityType: log.entityType,
            entityLabel: log.entityLabel,
            at: log.at,
          };
        }),
      });
    } catch (error) {
      tripIfQuota(error);
      if (isQuotaError(error)) {
        return handleRouteError(error);
      }
      return handleRouteError(error);
    }
  });
}
