"use client";

import { Plus, Wallet } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Card, PageHeader, Pagination } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, parseAmount } from "@/lib/format";
import { EMPTY_MESSAGES, SUCCESS_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Expense } from "@/lib/types";

const CATEGORIES = ["إيجار", "كهرباء", "رواتب", "قطع غيار", "صيانة المحل", "مواصلات", "تسويق", "أخرى"];

export function ExpensesView() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("expenses.manage");

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const list = useList<Expense>("/api/expenses", { from: from || undefined, to: to || undefined, limit: 20 });

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  async function submit() {
    setErrors({});
    if (!title.trim()) {
      setErrors({ title: "بيان المصروف مطلوب." });
      return;
    }
    if (parseAmount(amount) <= 0) {
      setErrors({ amount: "يرجى إدخال مبلغ أكبر من صفر." });
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/expenses", {
        title: title.trim(),
        category,
        amount: parseAmount(amount),
        notes: notes.trim(),
      });
      toast.success(SUCCESS_MESSAGES.created);
      setOpen(false);
      setTitle("");
      setAmount("");
      setNotes("");
      void list.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<Expense>[] = [
    { key: "title", title: "البيان", render: (row) => <span className="font-bold text-ink-800">{row.title}</span> },
    { key: "category", title: "التصنيف", align: "center", render: (row) => row.category },
    {
      key: "amount",
      title: "المبلغ",
      align: "center",
      render: (row) => <span className="font-bold text-rose-700">{formatMoney(row.amount)}</span>,
    },
    { key: "by", title: "المستخدم", hideOnMobile: true, render: (row) => row.byName },
    { key: "at", title: "التاريخ والوقت", align: "center", render: (row) => formatDateTime(row.at) },
    { key: "notes", title: "ملاحظات", hideOnMobile: true, render: (row) => row.notes || "—" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="المصروفات"
        description="تسجيل مصروفات المحل ومتابعتها."
        icon={<Wallet className="size-5" aria-hidden />}
        actions={
          canManage ? (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
              إضافة مصروف
            </Button>
          ) : null
        }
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
          emptyMessage={EMPTY_MESSAGES.generic}
          mobileCard={(row) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-800">{row.title}</p>
                <p className="truncate text-xs text-ink-500">
                  {row.category} — {formatDateTime(row.at)}
                </p>
              </div>
              <span className="shrink-0 font-bold text-rose-700">{formatMoney(row.amount)}</span>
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
        title="إضافة مصروف"
        size="sm"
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
        <div className="flex flex-col gap-4">
          <TextInput
            label="البيان"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={errors.title}
            required
            autoFocus
          />
          <SelectInput
            label="التصنيف"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            options={CATEGORIES.map((item) => ({ value: item, label: item }))}
          />
          <TextInput
            label="المبلغ"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            error={errors.amount}
            required
          />
          <TextArea label="ملاحظات" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
