"use client";

import { Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { DataTable, type Column } from "@/components/ui/data-table";
import { Card, PageHeader, Pagination, SearchInput, useDebounced } from "@/components/ui/misc";
import { formatDeviceSize, formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Device } from "@/lib/types";

export function DevicesView() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const list = useList<Device>("/api/devices", { q: debounced || undefined, limit: 20 });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const columns: Column<Device>[] = [
    {
      key: "device",
      title: "الجهاز",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.deviceType}</p>
          <p className="truncate text-xs text-ink-500">{row.code}</p>
        </div>
      ),
    },
    { key: "brand", title: "الشركة المصنعة", render: (row) => row.brand || "—" },
    { key: "model", title: "الموديل", hideOnMobile: true, render: (row) => row.model || "—" },
    {
      // المقاس المسجّل عند استلام الجهاز (حقل المقاس في نفس سجل الجهاز) بدل الرقم التسلسلي.
      key: "size",
      title: "المقاس",
      align: "center",
      render: (row) => formatDeviceSize(row.category) || <span className="text-ink-400">غير مسجّل</span>,
    },
    { key: "customer", title: "العميل", render: (row) => row.customerName },
    {
      key: "createdAt",
      title: "تاريخ الإضافة",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatShortDate(row.createdAt),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="الأجهزة"
        description="سجل كامل بالأجهزة المرتبطة بالعملاء."
        icon={<Smartphone className="size-5" aria-hidden />}
      />

      <Card padded={false}>
        <div className="border-b border-ink-200 p-3">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="ابحث بنوع الجهاز أو الموديل أو الرقم التسلسلي أو اسم العميل..."
          />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.devices}
          onRowClick={(row) => router.push(`/devices/${row.id}`)}
          mobileCard={(row) => (
            <div>
              <p className="font-bold text-ink-800">
                {row.deviceType} {row.brand ? `— ${row.brand}` : ""} {row.model ? `— ${row.model}` : ""}
              </p>
              <p className="text-xs text-ink-500">
                {row.customerName} — المقاس: {formatDeviceSize(row.category) || "غير مسجّل"}
              </p>
              <p className="text-xs text-ink-400">{row.code}</p>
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
