"use client";

import { ArrowRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";

import { PurgeDialog } from "@/components/admin/purge-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Badge, Card, InfoRow, PageHeader, RepairStatusBadge } from "@/components/ui/misc";
import { errorMessage } from "@/lib/api-client";
import { formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import type { Device, Repair } from "@/lib/types";

export function DeviceDetailView({ deviceId }: { deviceId: string }) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, error, isLoading, mutate } = useSWR<{ device: Device; repairs: Repair[] }>(
    `/api/devices/${deviceId}`,
  );

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data) return <ErrorState message="الجهاز غير موجود." />;

  const { device } = data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`${device.deviceType} — ${device.code}`}
        description={`العميل: ${device.customerName}`}
        actions={
          <>
            <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
              رجوع
            </Button>
            {hasPermission("records.delete") ? (
              <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleteOpen(true)}>
                حذف
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4">
        <Card title="بيانات الجهاز">
          <div className="grid gap-x-6 sm:grid-cols-2">
            <InfoRow label="رقم الجهاز" value={device.code} />
            <InfoRow label="نوع الجهاز" value={device.deviceType} />
            <InfoRow label="المقاس" value={device.category} />
            <InfoRow label="الشركة المصنعة" value={device.brand} />
            <InfoRow label="الموديل" value={device.model} />
            <InfoRow label="الرقم التسلسلي" value={device.serial ? <span dir="ltr">{device.serial}</span> : "—"} />
            <InfoRow label="رقم التعريف" value={device.imei ? <span dir="ltr">{device.imei}</span> : "—"} />
            <InfoRow label="اللون" value={device.color} />
            <InfoRow label="حالة الهيكل الخارجي" value={device.bodyCondition} />
            <InfoRow label="حالة الشاشة" value={device.screenCondition} />
            <InfoRow label="حالة البطارية" value={device.batteryCondition} />
            <InfoRow
              label="الملحقات المرفقة"
              value={
                <span className="flex flex-wrap justify-end gap-1">
                  {device.hasCharger ? <Badge tone="brand">شاحن</Badge> : null}
                  {device.hasCable ? <Badge tone="brand">كابل</Badge> : null}
                  {device.hasBox ? <Badge tone="brand">كرتونة</Badge> : null}
                  {!device.hasCharger && !device.hasCable && !device.hasBox ? "—" : null}
                </span>
              }
            />
            <InfoRow label="ملحقات أخرى" value={device.accessories} />
            <InfoRow
              label="العميل"
              value={
                <Link href={`/customers/${device.customerId}`} className="font-semibold text-brand-700">
                  {device.customerName}
                </Link>
              }
            />
            <InfoRow label="الوصف" value={device.description} />
            <InfoRow label="الملاحظات" value={device.notes} />
            <InfoRow label="تاريخ الإضافة" value={formatShortDate(device.createdAt)} />
          </div>
        </Card>
      </div>

      <Card title="عمليات الصيانة السابقة" padded={false}>
        {data.repairs.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-ink-500">{EMPTY_MESSAGES.repairs}</p>
        ) : (
          <ul className="divide-y divide-ink-100">
            {data.repairs.map((repair) => (
              <li key={repair.id}>
                <Link
                  href={`/repairs/${repair.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-brand-50/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink-800">{repair.number}</span>
                    <span className="block truncate text-xs text-ink-500">
                      {formatShortDate(repair.receivedAt)} — {repair.faultDescription?.slice(0, 70)}
                    </span>
                  </span>
                  <RepairStatusBadge status={repair.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PurgeDialog
        open={deleteOpen}
        kind="device"
        id={deviceId}
        fallbackLabel={`${device.code} — ${device.deviceType}`}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.push("/devices")}
      />
    </div>
  );
}
