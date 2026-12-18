"use client";

import { History } from "lucide-react";
import { useEffect, useState } from "react";

import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectInput, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, InfoRow, PageHeader, Pagination } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { AuditLog } from "@/lib/types";

const ENTITY_TYPES = [
  "عميل",
  "جهاز",
  "صيانة",
  "فاتورة",
  "منتج",
  "مخزون",
  "مورد",
  "دفعة",
  "مصروف",
  "مستخدم",
  "إعدادات",
  "طباعة",
  "جلسة",
];

const FIELD_LABELS: Record<string, string> = {
  name: "الاسم",
  phone: "رقم الهاتف",
  phone2: "رقم إضافي",
  email: "البريد الإلكتروني",
  address: "العنوان",
  notes: "ملاحظات",
  status: "الحالة",
  salePrice: "سعر البيع",
  costPrice: "سعر التكلفة",
  wholesalePrice: "سعر الجملة",
  quantity: "الكمية",
  minQuantity: "الحد الأدنى",
  role: "الصلاحية",
  active: "مفعّل",
  archived: "مؤرشف",
  total: "الإجمالي",
  paid: "المدفوع",
  remaining: "المتبقي",
};

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function AuditView() {
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<AuditLog | null>(null);

  const list = useList<AuditLog>("/api/audit", {
    status: entityType || undefined,
    from: from || undefined,
    to: to || undefined,
    limit: 20,
  });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityType, from, to]);

  const columns: Column<AuditLog>[] = [
    { key: "at", title: "التاريخ والوقت", render: (row) => formatDateTime(row.at) },
    {
      key: "user",
      title: "المستخدم",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink-800">{row.userName}</p>
          <p className="text-xs text-ink-500">{row.userRole === "admin" ? "مدير" : "موظف مبيعات"}</p>
        </div>
      ),
    },
    { key: "action", title: "العملية", render: (row) => row.action },
    { key: "entityType", title: "النوع", align: "center", render: (row) => <Badge tone="brand">{row.entityType}</Badge> },
    { key: "entityLabel", title: "العنصر", render: (row) => row.entityLabel || "—" },
  ];

  const changedKeys = selected
    ? Array.from(new Set([...Object.keys(selected.before ?? {}), ...Object.keys(selected.after ?? {})]))
    : [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="سجل العمليات"
        description="كل العمليات المهمة داخل النظام مع تفاصيل التغييرات."
        icon={<History className="size-5" aria-hidden />}
      />

      <Card padded={false}>
        <div className="grid gap-3 border-b border-ink-200 p-3 sm:grid-cols-3">
          <SelectInput
            label="نوع العنصر"
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            placeholder="كل الأنواع"
            options={ENTITY_TYPES.map((item) => ({ value: item, label: item }))}
          />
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
          emptyMessage={EMPTY_MESSAGES.audit}
          onRowClick={(row) => setSelected(row)}
          mobileCard={(row) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold text-ink-800">{row.action}</p>
                <Badge tone="brand">{row.entityType}</Badge>
              </div>
              <p className="truncate text-xs text-ink-600">{row.entityLabel || "—"}</p>
              <p className="text-xs text-ink-400">
                {row.userName} — {formatDateTime(row.at)}
              </p>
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

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="تفاصيل العملية"
        description={selected?.action}
        size="md"
      >
        {selected ? (
          <div className="flex flex-col gap-4">
            <div>
              <InfoRow label="المستخدم" value={selected.userName} />
              <InfoRow label="الصلاحية" value={selected.userRole === "admin" ? "مدير" : "موظف مبيعات"} />
              <InfoRow label="نوع العنصر" value={selected.entityType} />
              <InfoRow label="العنصر" value={selected.entityLabel} />
              <InfoRow label="التاريخ والوقت" value={formatDateTime(selected.at)} />
              <InfoRow label="عنوان الاتصال" value={selected.ip ? <span dir="ltr">{selected.ip}</span> : "—"} />
            </div>

            {changedKeys.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-ink-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-ink-200 bg-ink-50 text-ink-600">
                      <th className="px-3 py-2 text-start font-semibold">الحقل</th>
                      <th className="px-3 py-2 text-start font-semibold">قبل</th>
                      <th className="px-3 py-2 text-start font-semibold">بعد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changedKeys.map((key) => (
                      <tr key={key} className="border-b border-ink-100 last:border-0">
                        <td className="px-3 py-2 font-semibold text-ink-700">{FIELD_LABELS[key] ?? key}</td>
                        <td className="px-3 py-2 text-ink-500">{renderValue(selected.before?.[key])}</td>
                        <td className="px-3 py-2 text-ink-800">{renderValue(selected.after?.[key])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-ink-500">لا توجد تفاصيل إضافية لهذه العملية.</p>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
