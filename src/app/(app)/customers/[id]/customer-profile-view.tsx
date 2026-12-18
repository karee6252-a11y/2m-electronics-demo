"use client";

import { ArrowRight, Pencil, Phone, Receipt, Smartphone, Trash2, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";

import { PurgeDialog } from "@/components/admin/purge-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Badge, Card, InfoRow, PageHeader, RepairStatusBadge, StatCard, Tabs } from "@/components/ui/misc";
import { errorMessage } from "@/lib/api-client";
import { formatDateTime, formatDeviceSize, formatMoney, formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import type { Customer, Device, Invoice, Payment, Repair } from "@/lib/types";

import { CustomerFormModal } from "../customer-form";

interface ProfileData {
  customer: Customer;
  openBalance: number;
  devices: Device[];
  repairs: Repair[];
  invoices: Invoice[];
  payments: Payment[];
}

type TabKey = "devices" | "repairs" | "invoices" | "payments";

export function CustomerProfileView({ customerId }: { customerId: string }) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<TabKey>("repairs");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, error, isLoading, mutate } = useSWR<ProfileData>(`/api/customers/${customerId}/profile`);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data) return <ErrorState message="العميل غير موجود." />;

  const { customer } = data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={customer.name}
        description={`${customer.code} — عميل منذ ${formatShortDate(customer.createdAt)}`}
        actions={
          <>
            <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
              رجوع
            </Button>
            {hasPermission("customers.update") ? (
              <Button icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditOpen(true)}>
                تعديل
              </Button>
            ) : null}
            {hasPermission("records.delete") ? (
              <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleteOpen(true)}>
                حذف
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="عدد الأجهزة" value={String(customer.devicesCount ?? 0)} icon={<Smartphone className="size-5" aria-hidden />} />
        <StatCard label="عمليات الصيانة" value={String(customer.repairsCount ?? 0)} icon={<Wrench className="size-5" aria-hidden />} tone="info" />
        <StatCard label="إجمالي المبيعات" value={formatMoney(customer.totalSales ?? 0)} icon={<Receipt className="size-5" aria-hidden />} tone="success" />
        <StatCard
          label="المبالغ المتبقية"
          value={formatMoney(data.openBalance)}
          tone={data.openBalance > 0 ? "warning" : "neutral"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="بيانات العميل" className="lg:col-span-1">
          <InfoRow label="الاسم" value={customer.name} />
          <InfoRow
            label="رقم الهاتف"
            value={
              <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1 text-brand-700" dir="ltr">
                <Phone className="size-3.5" aria-hidden />
                {customer.phone}
              </a>
            }
          />
          <InfoRow label="رقم إضافي" value={customer.phone2 ? <span dir="ltr">{customer.phone2}</span> : "—"} />
          <InfoRow label="البريد الإلكتروني" value={customer.email ? <span dir="ltr">{customer.email}</span> : "—"} />
          <InfoRow label="العنوان" value={customer.address} />
          <InfoRow label="الملاحظات" value={customer.notes} />
          <InfoRow label="آخر تعامل" value={formatShortDate(customer.lastActivityAt)} />
          <InfoRow label="الحالة" value={customer.archived ? <Badge tone="danger">مؤرشف</Badge> : <Badge tone="success">نشط</Badge>} />
        </Card>

        <Card className="lg:col-span-2" padded={false}>
          <div className="p-3">
            <Tabs
              tabs={[
                { key: "repairs", label: "الصيانة", badge: data.repairs.length },
                { key: "invoices", label: "الفواتير", badge: data.invoices.length },
                { key: "devices", label: "الأجهزة", badge: data.devices.length },
                { key: "payments", label: "المدفوعات", badge: data.payments.length },
              ]}
              active={tab}
              onChange={setTab}
            />
          </div>

          {tab === "repairs" ? (
            <ListBlock
              empty={EMPTY_MESSAGES.repairs}
              items={data.repairs.map((repair) => ({
                id: repair.id,
                href: `/repairs/${repair.id}`,
                title: `${repair.number} — ${repair.device?.deviceType ?? ""}`,
                subtitle: `${formatShortDate(repair.receivedAt)} — ${repair.faultDescription?.slice(0, 60) ?? ""}`,
                trailing: <RepairStatusBadge status={repair.status} />,
              }))}
            />
          ) : null}

          {tab === "invoices" ? (
            <ListBlock
              empty={EMPTY_MESSAGES.invoices}
              items={data.invoices.map((invoice) => ({
                id: invoice.id,
                href: `/sales/${invoice.id}`,
                title: invoice.number,
                subtitle: `${formatDateTime(invoice.createdAt)} — ${invoice.createdByName}`,
                trailing: (
                  <span className="text-sm font-bold text-brand-700">{formatMoney(invoice.total)}</span>
                ),
              }))}
            />
          ) : null}

          {tab === "devices" ? (
            <ListBlock
              empty={EMPTY_MESSAGES.devices}
              items={data.devices.map((device) => ({
                id: device.id,
                href: `/devices/${device.id}`,
                title: `${device.code} — ${device.deviceType}`,
                subtitle: [device.brand, device.model, formatDeviceSize(device.category)].filter(Boolean).join(" — ") || "—",
                trailing: null,
              }))}
            />
          ) : null}

          {tab === "payments" ? (
            <ListBlock
              empty={EMPTY_MESSAGES.payments}
              items={data.payments.map((payment) => ({
                id: payment.id,
                href: payment.refType === "فاتورة" ? `/sales/${payment.refId}` : `/repairs/${payment.refId}`,
                title: `${payment.refType} ${payment.refNumber}`,
                subtitle: `${formatDateTime(payment.at)} — ${payment.method} — ${payment.byName}`,
                trailing: payment.voided ? (
                  <span className="text-sm font-bold text-ink-400 line-through" title="دفعة على عملية ملغاة">
                    {formatMoney(payment.amount)} (ملغاة)
                  </span>
                ) : (
                  <span className="text-sm font-bold text-emerald-700">{formatMoney(payment.amount)}</span>
                ),
              }))}
            />
          ) : null}
        </Card>
      </div>

      <CustomerFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        customer={customer}
        onSaved={() => void mutate()}
      />

      <PurgeDialog
        open={deleteOpen}
        kind="customer"
        id={customerId}
        fallbackLabel={customer.name}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.push("/customers")}
      />
    </div>
  );
}

function ListBlock({
  items,
  empty,
}: {
  items: { id: string; href: string; title: string; subtitle: string; trailing: React.ReactNode }[];
  empty: string;
}) {
  if (items.length === 0) {
    return <p className="px-4 py-12 text-center text-sm text-ink-500">{empty}</p>;
  }
  return (
    <ul className="divide-y divide-ink-100 border-t border-ink-100">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={item.href} className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-brand-50/50">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink-800">{item.title}</span>
              <span className="block truncate text-xs text-ink-500">{item.subtitle}</span>
            </span>
            {item.trailing}
          </Link>
        </li>
      ))}
    </ul>
  );
}
