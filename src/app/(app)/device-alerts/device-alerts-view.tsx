"use client";

import { BellRing, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSWRConfig } from "swr";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge, Card, PageHeader, Pagination, RepairStatusBadge } from "@/components/ui/misc";
import { formatDeviceSize, formatHeldDays, formatMoney, formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import { HELD_DEVICE_ALERT_DAYS, type HeldDeviceAlert } from "@/lib/types";
import {
  openBlankTab,
  openWhatsApp,
  prefetchWhatsAppTemplates,
  repairedWhatsAppMessage,
} from "@/lib/whatsapp";

export function DeviceAlertsView() {
  const router = useRouter();
  const toast = useToast();
  const { mutate: globalMutate } = useSWRConfig();
  const list = useList<HeldDeviceAlert>("/api/repairs/held-alerts", { limit: 20, notify: "1" });

  useEffect(() => {
    void globalMutate("/api/repairs/held-alerts/summary");
  }, [globalMutate, list.items.length]);

  async function contactCustomer(row: HeldDeviceAlert, event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const tab = openBlankTab();
    prefetchWhatsAppTemplates();
    try {
      const message = await repairedWhatsAppMessage({
        name: row.customerName,
        device: row.deviceType,
        number: row.number,
      });
      const opened = openWhatsApp(row.customerPhone, message, tab);
      if (!opened) {
        tab?.close();
        toast.error("لا يوجد رقم واتساب مسجّل لهذا العميل.");
      }
    } catch {
      tab?.close();
      toast.error("تعذّر فتح واتساب، يرجى المحاولة مرة أخرى.");
    }
  }

  const columns: Column<HeldDeviceAlert>[] = [
    {
      key: "number",
      title: "رقم العملية",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.number}</p>
          <p className="truncate text-xs text-ink-500">انتهت في {formatShortDate(row.completedAt)}</p>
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
            {row.customerPhone || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "device",
      title: "الجهاز",
      hideOnMobile: true,
      render: (row) =>
        [row.deviceType, row.brand, row.model, formatDeviceSize(row.size)].filter(Boolean).join(" — ") || "—",
    },
    { key: "status", title: "الحالة", align: "center", render: (row) => <RepairStatusBadge status={row.status} /> },
    {
      key: "days",
      title: "مدة الانتظار",
      align: "center",
      render: (row) =>
        row.overdue ? (
          <Badge tone="danger">تنبيه — منذ {formatHeldDays(row.daysHeld)}</Badge>
        ) : (
          <Badge tone="info">منذ {formatHeldDays(row.daysHeld)}</Badge>
        ),
    },
    {
      key: "remaining",
      title: "المتبقي",
      align: "center",
      hideOnMobile: true,
      render: (row) =>
        row.remaining > 0 ? <Badge tone="warning">{formatMoney(row.remaining)}</Badge> : <Badge tone="success">مسدّد</Badge>,
    },
    {
      key: "whatsapp",
      title: "تواصل",
      align: "center",
      render: (row) => (
        <Button
          size="sm"
          variant="success"
          icon={<MessageCircle className="size-4" aria-hidden />}
          onClick={(event) => void contactCustomer(row, event)}
        >
          واتساب
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="تنبيهات الأجهزة"
        description={`كل الأجهزة التي خلصت صيانتها ولم تُسلَّم بعد. بعد ${HELD_DEVICE_ALERT_DAYS} يوم يتغيّر اللون ويصل تنبيه.`}
        icon={<BellRing className="size-5" aria-hidden />}
      />

      <Card padded={false}>
        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={EMPTY_MESSAGES.deviceAlerts}
          onRowClick={(row) => router.push(`/repairs/${row.id}`)}
          rowClassName={(row) =>
            row.overdue
              ? "!border-rose-300 !bg-rose-50 hover:!bg-rose-100"
              : "hover:bg-brand-50/60"
          }
          mobileCard={(row) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold text-ink-800">{row.number}</p>
                {row.overdue ? (
                  <Badge tone="danger">تنبيه — منذ {formatHeldDays(row.daysHeld)}</Badge>
                ) : (
                  <Badge tone="info">منذ {formatHeldDays(row.daysHeld)}</Badge>
                )}
              </div>
              <p className="truncate text-xs text-ink-600">
                {row.customerName} — {row.deviceType}
              </p>
              <div className="flex items-center justify-between gap-2">
                <RepairStatusBadge status={row.status} />
                <Button
                  size="sm"
                  variant="success"
                  icon={<MessageCircle className="size-4" aria-hidden />}
                  onClick={(event) => void contactCustomer(row, event)}
                >
                  واتساب
                </Button>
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
