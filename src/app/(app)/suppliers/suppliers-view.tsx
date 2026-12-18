"use client";

import { Pencil, Plus, ShoppingCart, Truck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, PageHeader, Pagination, SearchInput, useDebounced } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { formatMoney, parseAmount } from "@/lib/format";
import { EMPTY_MESSAGES, SUCCESS_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Supplier } from "@/lib/types";

interface FormValues {
  name: string;
  phone: string;
  phone2: string;
  email: string;
  address: string;
  notes: string;
  totalPurchases: string;
  paid: string;
}

const EMPTY: FormValues = {
  name: "",
  phone: "",
  phone2: "",
  email: "",
  address: "",
  notes: "",
  totalPurchases: "0",
  paid: "0",
};

export function SuppliersView() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("suppliers.manage");

  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const list = useList<Supplier>("/api/suppliers", { q: debounced || undefined, limit: 20 });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  function openForm(supplier: Supplier | null) {
    setEditing(supplier);
    setErrors({});
    setValues(
      supplier
        ? {
            name: supplier.name ?? "",
            phone: supplier.phone ?? "",
            phone2: supplier.phone2 ?? "",
            email: supplier.email ?? "",
            address: supplier.address ?? "",
            notes: supplier.notes ?? "",
            totalPurchases: String(supplier.totalPurchases ?? 0),
            paid: String(supplier.paid ?? 0),
          }
        : EMPTY,
    );
    setOpen(true);
  }

  async function submit() {
    setErrors({});
    if (!values.name.trim()) {
      setErrors({ name: "اسم المورد مطلوب." });
      return;
    }
    if (!values.phone.trim()) {
      setErrors({ phone: "رقم الهاتف مطلوب." });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        phone: values.phone.trim(),
        phone2: values.phone2.trim(),
        email: values.email.trim(),
        address: values.address.trim(),
        notes: values.notes.trim(),
        totalPurchases: parseAmount(values.totalPurchases),
        paid: parseAmount(values.paid),
      };
      if (editing) await api.patch(`/api/suppliers/${editing.id}`, payload);
      else await api.post("/api/suppliers", payload);
      toast.success(editing ? SUCCESS_MESSAGES.updated : SUCCESS_MESSAGES.created);
      setOpen(false);
      void list.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<Supplier>[] = [
    { key: "name", title: "اسم المورد", render: (row) => <span className="font-bold text-ink-800">{row.name}</span> },
    { key: "phone", title: "رقم الهاتف", render: (row) => <span dir="ltr">{row.phone}</span> },
    { key: "phone2", title: "رقم إضافي", hideOnMobile: true, render: (row) => <span dir="ltr">{row.phone2 || "—"}</span> },
    { key: "address", title: "العنوان", hideOnMobile: true, render: (row) => row.address || "—" },
    {
      key: "totalPurchases",
      title: "إجمالي المشتريات",
      align: "center",
      render: (row) => formatMoney(row.totalPurchases ?? 0),
    },
    { key: "paid", title: "المدفوع", align: "center", hideOnMobile: true, render: (row) => formatMoney(row.paid ?? 0) },
    {
      key: "remaining",
      title: "المتبقي",
      align: "center",
      render: (row) =>
        (row.remaining ?? 0) > 0 ? <Badge tone="warning">{formatMoney(row.remaining)}</Badge> : <Badge tone="success">لا يوجد</Badge>,
    },
    ...(canManage
      ? [
          {
            key: "actions",
            title: "إجراءات",
            align: "center" as const,
            render: (row: Supplier) => (
              <Button variant="ghost" size="icon" aria-label="تعديل" onClick={() => openForm(row)}>
                <Pencil className="size-4" aria-hidden />
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="الموردون"
        description="بيانات الموردين والمشتريات والمستحقات."
        icon={<Truck className="size-5" aria-hidden />}
        actions={
          <>
            {hasPermission("purchases.create") ? (
              <Link
                href="/purchases/new"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink-200 px-4 text-sm font-semibold text-ink-700 transition hover:border-brand-300 hover:text-brand-700"
              >
                <ShoppingCart className="size-4" aria-hidden />
                فاتورة مشتريات
              </Link>
            ) : null}
            {canManage ? (
              <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => openForm(null)}>
                إضافة مورد
              </Button>
            ) : null}
          </>
        }
      />

      <Card padded={false}>
        <div className="border-b border-ink-200 p-3">
          <SearchInput value={query} onChange={setQuery} placeholder="ابحث باسم المورد أو رقم الهاتف..." />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.suppliers}
          mobileCard={(row) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-800">{row.name}</p>
                <p className="truncate text-xs text-ink-500" dir="ltr">
                  {row.phone}
                </p>
              </div>
              {(row.remaining ?? 0) > 0 ? <Badge tone="warning">{formatMoney(row.remaining)}</Badge> : null}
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
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "تعديل بيانات المورد" : "إضافة مورد جديد"}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              إلغاء
            </Button>
            <Button onClick={() => void submit()} loading={saving}>
              حفظ
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="اسم المورد"
            value={values.name}
            onChange={(event) => setValues({ ...values, name: event.target.value })}
            error={errors.name}
            required
            autoFocus
          />
          <TextInput
            label="رقم الهاتف"
            value={values.phone}
            onChange={(event) => setValues({ ...values, phone: event.target.value })}
            error={errors.phone}
            dir="ltr"
            className="text-start"
            required
          />
          <TextInput
            label="رقم إضافي"
            value={values.phone2}
            onChange={(event) => setValues({ ...values, phone2: event.target.value })}
            dir="ltr"
            className="text-start"
          />
          <TextInput
            label="البريد الإلكتروني"
            value={values.email}
            onChange={(event) => setValues({ ...values, email: event.target.value })}
            error={errors.email}
            dir="ltr"
            className="text-start"
          />
          <TextInput
            label="العنوان"
            value={values.address}
            onChange={(event) => setValues({ ...values, address: event.target.value })}
            wrapperClassName="sm:col-span-2"
          />
          <TextInput
            label="إجمالي المشتريات"
            value={values.totalPurchases}
            onChange={(event) => setValues({ ...values, totalPurchases: event.target.value })}
            inputMode="decimal"
          />
          <TextInput
            label="المدفوع"
            value={values.paid}
            onChange={(event) => setValues({ ...values, paid: event.target.value })}
            inputMode="decimal"
          />
          <TextArea
            label="ملاحظات"
            value={values.notes}
            onChange={(event) => setValues({ ...values, notes: event.target.value })}
            wrapperClassName="sm:col-span-2"
          />
        </div>
      </Modal>
    </div>
  );
}
