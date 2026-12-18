"use client";

import { Plus, ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ErrorState } from "@/components/ui/feedback";
import { Badge, Card, PageHeader, Pagination } from "@/components/ui/misc";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { useList } from "@/lib/hooks/use-list";
import type { PurchaseInvoice } from "@/lib/types";

export function PurchasesView() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const allowed = hasPermission("purchases.view");
  const list = useList<PurchaseInvoice>("/api/purchases", { limit: 20 }, allowed);

  if (!allowed) return <ErrorState message="فواتير المشتريات متاحة للمدير فقط." />;

  const columns: Column<PurchaseInvoice>[] = [
    {
      key: "number",
      title: "رقم الفاتورة",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.number}</p>
          <p className="truncate text-xs text-ink-500">{formatDateTime(row.createdAt)}</p>
        </div>
      ),
    },
    { key: "supplier", title: "المورد", render: (row) => row.supplierName },
    {
      key: "items",
      title: "الأصناف",
      align: "center",
      hideOnMobile: true,
      render: (row) => `${formatNumber(row.itemsCount ?? row.items?.length ?? 0)} صنف / ${formatNumber(row.totalQuantity ?? 0)} قطعة`,
    },
    { key: "total", title: "الإجمالي", align: "center", render: (row) => formatMoney(row.total) },
    {
      key: "remaining",
      title: "المتبقي للمورد",
      align: "center",
      render: (row) =>
        row.status === "ملغاة" ? (
          "—"
        ) : row.remaining > 0 ? (
          <Badge tone="warning">{formatMoney(row.remaining)}</Badge>
        ) : (
          <Badge tone="success">مسدّدة</Badge>
        ),
    },
    {
      key: "status",
      title: "الحالة",
      align: "center",
      render: (row) =>
        row.status === "ملغاة" ? <Badge tone="danger">ملغاة</Badge> : <Badge tone="brand">{row.status}</Badge>,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="المشتريات"
        description="فواتير الشراء من الموردين: فاتورة واحدة لكل مورد فيها أكثر من صنف."
        icon={<ShoppingCart className="size-5" aria-hidden />}
        actions={
          hasPermission("purchases.create") ? (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => router.push("/purchases/new")}>
              فاتورة مشتريات جديدة
            </Button>
          ) : null
        }
      />

      <Card padded={false}>
        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage="لا توجد فواتير مشتريات مسجّلة بعد."
          onRowClick={(row) => router.push(`/purchases/${row.id}`)}
          mobileCard={(row) => (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold text-ink-800">{row.number}</p>
                <span className="shrink-0 font-bold text-brand-700">{formatMoney(row.total)}</span>
              </div>
              <p className="truncate text-xs text-ink-600">
                {row.supplierName} — {formatNumber(row.itemsCount ?? row.items?.length ?? 0)} صنف
                {row.status === "ملغاة" ? " — ملغاة" : ""}
              </p>
              <p className="text-xs text-ink-500">{formatDateTime(row.createdAt)}</p>
            </div>
          )}
        />

        <Pagination
          page={list.page}
          hasNext={list.hasNext}
          onNext={list.next}
          onPrevious={list.previous}
          loading={list.loading}
        />
      </Card>
    </div>
  );
}
