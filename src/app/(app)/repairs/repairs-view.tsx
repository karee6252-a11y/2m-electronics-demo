"use client";

import { Plus, Wrench } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectInput } from "@/components/ui/field";
import { Badge, Card, PageHeader, Pagination, RepairStatusBadge, SearchInput, useDebounced } from "@/components/ui/misc";
import { formatDeviceSize, formatMoney, formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import { REPAIR_STATUSES, isRepairDelivered, type Repair } from "@/lib/types";

export function RepairsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const debounced = useDebounced(query);

  const list = useList<Repair>("/api/repairs", {
    q: debounced || undefined,
    status: status || undefined,
    limit: 20,
  });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, status]);

  const columns: Column<Repair>[] = [
    {
      key: "number",
      title: "رقم العملية",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.number}</p>
          <p className="truncate text-xs text-ink-500">{formatShortDate(row.receivedAt)}</p>
        </div>
      ),
    },
    {
      key: "customer",
      title: "العميل",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate">{row.customerName}</p>
          <p className="truncate text-xs text-ink-500" dir="ltr">
            {row.customerPhone}
          </p>
        </div>
      ),
    },
    {
      key: "device",
      title: "الجهاز",
      hideOnMobile: true,
      render: (row) =>
        [row.device?.deviceType, row.device?.brand, row.device?.model, formatDeviceSize(row.device?.category)]
          .filter(Boolean)
          .join(" — "),
    },
    { key: "status", title: "الحالة", align: "center", render: (row) => <RepairStatusBadge status={row.status} /> },
    {
      key: "cost",
      title: "قيمة الصيانة",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatMoney(row.finalCost || row.estimatedCost),
    },
    {
      key: "remaining",
      title: "المتبقي",
      align: "center",
      render: (row) =>
        row.remaining > 0 ? <Badge tone="warning">{formatMoney(row.remaining)}</Badge> : <Badge tone="success">مسدّد</Badge>,
    },
    {
      key: "expected",
      title: "موعد التسليم",
      align: "center",
      hideOnMobile: true,
      render: (row) => {
        if (!row.expectedDeliveryAt) return "—";
        const late = new Date(row.expectedDeliveryAt).getTime() < Date.now() && !isRepairDelivered(row.status);
        return late ? (
          <Badge tone="danger">متأخر — {formatShortDate(row.expectedDeliveryAt)}</Badge>
        ) : (
          formatShortDate(row.expectedDeliveryAt)
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="الصيانة"
        description="متابعة الأجهزة المستلمة وحالات الصيانة."
        icon={<Wrench className="size-5" aria-hidden />}
        actions={
          hasPermission("repairs.create") ? (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => router.push("/repairs/new")}>
              استلام جهاز
            </Button>
          ) : null
        }
      />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-ink-200 p-3 sm:flex-row sm:items-end">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="ابحث برقم العملية أو اسم العميل أو الهاتف أو الرقم التسلسلي..."
            className="flex-1"
          />
          <SelectInput
            label="تصفية حسب الحالة"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            placeholder="كل الحالات"
            options={REPAIR_STATUSES.map((item) => ({ value: item, label: item }))}
            wrapperClassName="sm:w-56"
          />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={debounced || status ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.repairs}
          onRowClick={(row) => router.push(`/repairs/${row.id}`)}
          mobileCard={(row) => (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold text-ink-800">{row.number}</p>
                <RepairStatusBadge status={row.status} />
              </div>
              <p className="truncate text-xs text-ink-600">
                {row.customerName} — {row.device?.deviceType}
              </p>
              <div className="flex items-center justify-between text-xs text-ink-500">
                <span>{formatShortDate(row.receivedAt)}</span>
                <span>{row.remaining > 0 ? `متبقي ${formatMoney(row.remaining)}` : "مسدّد"}</span>
              </div>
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
