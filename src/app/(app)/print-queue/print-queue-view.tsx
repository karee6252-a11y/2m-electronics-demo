"use client";

import { Printer, RefreshCw, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge, Card, PageHeader, Pagination, Tabs, type BadgeTone } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { PrintJob, PrintJobStatus } from "@/lib/types";

const STATUS_TONE: Record<PrintJobStatus, BadgeTone> = {
  "في الانتظار": "info",
  "قيد الطباعة": "warning",
  "تمت الطباعة": "success",
  "فشلت الطباعة": "danger",
};

type Filter = "all" | PrintJobStatus;

export function PrintQueueView() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canRetry = hasPermission("printing.queue.retry");

  const [filter, setFilter] = useState<Filter>("all");
  const [retrying, setRetrying] = useState<string | null>(null);

  const list = useList<PrintJob>("/api/print-jobs", {
    status: filter === "all" ? undefined : filter,
    limit: 20,
  });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  // تحديث دوري خفيف لمتابعة تقدّم مهام الطباعة
  useEffect(() => {
    const timer = window.setInterval(() => void list.refresh(), 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function retry(job: PrintJob) {
    setRetrying(job.id);
    try {
      await api.post(`/api/print-jobs/${job.id}/retry`);
      toast.success("تمت إعادة إضافة المهمة إلى قائمة الانتظار.");
      void list.refresh();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setRetrying(null);
    }
  }

  const columns: Column<PrintJob>[] = [
    {
      key: "type",
      title: "نوع المستند",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.type}</p>
          <p className="truncate text-xs text-ink-500">{row.refNumber}</p>
        </div>
      ),
    },
    {
      key: "target",
      title: "الطابعة",
      align: "center",
      render: (row) => (row.target === "label" ? "طابعة الملصقات" : "طابعة الفواتير"),
    },
    {
      key: "status",
      title: "الحالة",
      align: "center",
      render: (row) => <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{row.status}</Badge>,
    },
    { key: "attempts", title: "المحاولات", align: "center", hideOnMobile: true, render: (row) => row.attempts },
    {
      key: "reprint",
      title: "إعادة طباعة",
      align: "center",
      hideOnMobile: true,
      render: (row) => (row.isReprint ? "نعم" : "لا"),
    },
    { key: "by", title: "المستخدم", hideOnMobile: true, render: (row) => row.createdByName },
    { key: "createdAt", title: "التاريخ والوقت", align: "center", render: (row) => formatDateTime(row.createdAt) },
    { key: "error", title: "الخطأ", hideOnMobile: true, render: (row) => row.error || "—" },
    ...(canRetry
      ? [
          {
            key: "actions",
            title: "إجراءات",
            align: "center" as const,
            render: (row: PrintJob) =>
              row.status === "فشلت الطباعة" ? (
                <Button
                  variant="outline"
                  size="sm"
                  loading={retrying === row.id}
                  icon={<RotateCcw className="size-4" aria-hidden />}
                  onClick={() => void retry(row)}
                >
                  إعادة المحاولة
                </Button>
              ) : (
                "—"
              ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="قائمة الطباعة"
        description="متابعة مهام الطباعة المرسلة إلى برنامج الطباعة المحلي."
        icon={<Printer className="size-5" aria-hidden />}
        actions={
          <Button variant="outline" icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => void list.refresh()}>
            تحديث
          </Button>
        }
      />

      <Card padded={false}>
        <div className="border-b border-ink-200 p-3">
          <Tabs
            tabs={[
              { key: "all", label: "الكل" },
              { key: "في الانتظار", label: "في الانتظار" },
              { key: "قيد الطباعة", label: "قيد الطباعة" },
              { key: "تمت الطباعة", label: "تمت الطباعة" },
              { key: "فشلت الطباعة", label: "فشلت الطباعة" },
            ]}
            active={filter}
            onChange={(key) => setFilter(key as Filter)}
          />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={EMPTY_MESSAGES.printQueue}
          mobileCard={(row) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold text-ink-800">{row.type}</p>
                <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{row.status}</Badge>
              </div>
              <p className="truncate text-xs text-ink-600">{row.refNumber}</p>
              <p className="text-xs text-ink-400">{formatDateTime(row.createdAt)}</p>
              {canRetry && row.status === "فشلت الطباعة" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1 self-start"
                  loading={retrying === row.id}
                  onClick={() => void retry(row)}
                >
                  إعادة المحاولة
                </Button>
              ) : null}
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
