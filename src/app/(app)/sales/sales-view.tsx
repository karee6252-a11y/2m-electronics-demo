"use client";

import { Plus, Receipt } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge, Card, PageHeader, Pagination, SearchInput, useDebounced } from "@/components/ui/misc";
import { formatDateTime, formatMoney } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Invoice } from "@/lib/types";

export function SalesView() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const list = useList<Invoice>("/api/invoices", { q: debounced || undefined, limit: 20 });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const columns: Column<Invoice>[] = [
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
    { key: "customer", title: "العميل", render: (row) => row.customerName },
    { key: "employee", title: "الموظف", hideOnMobile: true, render: (row) => row.createdByName },
    { key: "items", title: "الأصناف", align: "center", hideOnMobile: true, render: (row) => row.items?.length ?? 0 },
    { key: "total", title: "الإجمالي", align: "center", render: (row) => formatMoney(row.total) },
    {
      key: "remaining",
      title: "المتبقي",
      align: "center",
      render: (row) =>
        row.remaining > 0 ? <Badge tone="warning">{formatMoney(row.remaining)}</Badge> : <Badge tone="success">مسدّدة</Badge>,
    },
    { key: "method", title: "طريقة الدفع", align: "center", hideOnMobile: true, render: (row) => row.paymentMethod },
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
        title="المبيعات"
        description="جميع فواتير البيع الصادرة من المركز."
        icon={<Receipt className="size-5" aria-hidden />}
        actions={
          hasPermission("invoices.create") ? (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => router.push("/sales/new")}>
              فاتورة جديدة
            </Button>
          ) : null
        }
      />

      <Card padded={false}>
        <div className="border-b border-ink-200 p-3">
          <SearchInput value={query} onChange={setQuery} placeholder="ابحث برقم الفاتورة أو اسم العميل أو المنتج..." />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.invoices}
          onRowClick={(row) => router.push(`/sales/${row.id}`)}
          mobileCard={(row) => (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold text-ink-800">{row.number}</p>
                <span className="shrink-0 font-bold text-brand-700">{formatMoney(row.total)}</span>
              </div>
              <p className="truncate text-xs text-ink-600">
                {row.customerName} — {row.createdByName}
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
