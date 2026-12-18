import ExcelJS from "exceljs";
import { z } from "zod";

import { can } from "@/lib/permissions";
import { formatShortDate } from "@/lib/format";
import { requireUser } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { AppError, clientIp, handleRouteError, parseQuery } from "@/lib/server/http";
import { buildReport, REPORT_COLUMNS, REPORT_LABELS, type ReportType } from "@/lib/server/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  type: z.enum(["sales", "profit", "inventory", "repairs", "staff", "customers"], {
    message: "نوع التقرير غير صحيح.",
  }),
  from: z.string().trim().max(20).optional(),
  to: z.string().trim().max(20).optional(),
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
});

const DATE_KEYS = new Set(["createdAt", "receivedAt", "at", "deliveredAt"]);

function displayValue(key: string, value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (DATE_KEYS.has(key)) return formatShortDate(String(value));
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (typeof value === "number") return value;
  return String(value);
}

/** تصدير التقارير بأسماء أعمدة عربية. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    if (!can(user.role, "reports.export")) throw new AppError("FORBIDDEN", "التصدير متاح للمدير فقط.");

    const query = parseQuery(request, schema);
    const type = query.type as ReportType;
    const report = await buildReport(user, type, query.from, query.to);
    const columns = REPORT_COLUMNS[type];
    const title = REPORT_LABELS[type];
    const fileBase = `${title}-${formatShortDate(report.period.from)}-${formatShortDate(report.period.to)}`.replace(
      /[\\/:*?"<>|]/g,
      "-",
    );

    await writeAudit({
      user,
      action: "تصدير تقرير",
      entityType: "تقرير",
      entityLabel: title,
      ip: clientIp(request),
    });

    if (query.format === "csv") {
      const header = columns.map((column) => column.header).join(",");
      const lines = report.rows.map((row) =>
        columns
          .map((column) => {
            const value = String(displayValue(column.key, row[column.key]));
            return `"${value.replace(/"/g, '""')}"`;
          })
          .join(","),
      );
      // علامة ترتيب البايتات تضمن ظهور العربية بشكل صحيح في برامج الجداول
      const csv = `\uFEFF${header}\n${lines.join("\n")}`;
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${fileBase}.csv`)}`,
        },
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "مركز 2M";
    workbook.created = new Date();
    const sheet = workbook.addWorksheet(title.slice(0, 30), {
      views: [{ rightToLeft: true, state: "frozen", ySplit: 3 }],
    });

    sheet.mergeCells(1, 1, 1, Math.max(1, columns.length));
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = title;
    titleCell.font = { bold: true, size: 14 };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };

    sheet.mergeCells(2, 1, 2, Math.max(1, columns.length));
    const periodCell = sheet.getCell(2, 1);
    periodCell.value = `الفترة من ${formatShortDate(report.period.from)} إلى ${formatShortDate(report.period.to)}`;
    periodCell.alignment = { horizontal: "center" };

    const headerRow = sheet.getRow(3);
    columns.forEach((column, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = column.header;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D34DA" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    });
    headerRow.commit();

    report.rows.forEach((row, rowIndex) => {
      const sheetRow = sheet.getRow(rowIndex + 4);
      columns.forEach((column, index) => {
        sheetRow.getCell(index + 1).value = displayValue(column.key, row[column.key]);
      });
      sheetRow.commit();
    });

    columns.forEach((column, index) => {
      sheet.getColumn(index + 1).width = Math.max(14, Math.min(34, column.header.length + 10));
    });

    if (report.totals) {
      const totalsRow = sheet.getRow(report.rows.length + 5);
      totalsRow.getCell(1).value = "الإجماليات";
      totalsRow.getCell(1).font = { bold: true };
      let column = 2;
      for (const [key, value] of Object.entries(report.totals)) {
        totalsRow.getCell(column).value = `${TOTALS_LABELS[key] ?? key}: ${value}`;
        column += 1;
      }
      totalsRow.commit();
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${fileBase}.xlsx`)}`,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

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
  inventorySaleValue: "قيمة المخزون بسعر البيع",
  lowStockCount: "منتجات منخفضة المخزون",
  total: "الإجمالي",
  repaired: "تم الإصلاح",
  notRepaired: "لم يتم الإصلاح",
  ready: "جاهز للاستلام",
  delivered: "تم التسليم",
};
