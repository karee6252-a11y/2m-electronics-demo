"use client";

import { CreditCard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { DataTable, type Column } from "@/components/ui/data-table";
import { TextInput } from "@/components/ui/field";
import { Badge, Card, PageHeader, Pagination } from "@/components/ui/misc";
import { formatDateTime, formatMoney } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Payment } from "@/lib/types";

export function PaymentsView() {
  const router = useRouter();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const list = useList<Payment>("/api/payments", { from: from || undefined, to: to || undefined, limit: 20 });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const columns: Column<Payment>[] = [
    {
      key: "ref",
      title: "العملية",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.refNumber}</p>
          <Badge tone={row.refType === "فاتورة" ? "brand" : "info"}>{row.refType}</Badge>
        </div>
      ),
    },
    { key: "customer", title: "العميل", render: (row) => row.customerName },
    {
      key: "amount",
      title: "المبلغ",
      align: "center",
      render: (row) =>
        row.voided ? (
          <span className="inline-flex items-center gap-1">
            <span className="font-bold text-ink-400 line-through">{formatMoney(row.amount)}</span>
            <Badge tone="danger">ملغاة</Badge>
          </span>
        ) : (
          <span className={row.amount < 0 ? "font-bold text-rose-700" : "font-bold text-emerald-700"}>
            {formatMoney(row.amount)}
          </span>
        ),
    },
    { key: "method", title: "طريقة الدفع", align: "center", render: (row) => row.method },
    { key: "by", title: "الموظف", hideOnMobile: true, render: (row) => row.byName },
    { key: "at", title: "التاريخ والوقت", align: "center", render: (row) => formatDateTime(row.at) },
    { key: "notes", title: "ملاحظات", hideOnMobile: true, render: (row) => row.notes || "—" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="المدفوعات"
        description="جميع الدفعات المسجّلة على الفواتير وعمليات الصيانة."
        icon={<CreditCard className="size-5" aria-hidden />}
      />

      <Card padded={false}>
        <div className="grid gap-3 border-b border-ink-200 p-3 sm:grid-cols-2 lg:w-1/2">
          <TextInput label="من تاريخ" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <TextInput label="إلى تاريخ" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={EMPTY_MESSAGES.payments}
          onRowClick={(row) =>
            router.push(row.refType === "فاتورة" ? `/sales/${row.refId}` : `/repairs/${row.refId}`)
          }
          mobileCard={(row) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-800">{row.refNumber}</p>
                <p className="truncate text-xs text-ink-500">
                  {row.customerName} — {row.method}
                </p>
                <p className="text-xs text-ink-400">{formatDateTime(row.at)}</p>
              </div>
              <span className="shrink-0 font-bold text-emerald-700">{formatMoney(row.amount)}</span>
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
