"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PurgeDialog } from "@/components/admin/purge-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { ForbiddenState } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, PageHeader, Pagination, SearchInput, Tabs, useDebounced } from "@/components/ui/misc";
import { CustomerFormModal } from "../customers/customer-form";
import { ProductFormModal } from "../products/product-form";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, parseAmount } from "@/lib/format";
import { useList } from "@/lib/hooks/use-list";
import { EMPTY_MESSAGES, SUCCESS_MESSAGES } from "@/lib/messages";
import type { PurgeKind } from "@/lib/purge";
import type { Customer, Device, Expense, Invoice, Payment, Product, Repair } from "@/lib/types";

type TabKey = PurgeKind;

const TABS: { key: TabKey; label: string }[] = [
  { key: "customer", label: "عملاء" },
  { key: "invoice", label: "فواتير" },
  { key: "repair", label: "صيانة" },
  { key: "payment", label: "مدفوعات" },
  { key: "expense", label: "مصروفات" },
  { key: "device", label: "أجهزة" },
  { key: "product", label: "منتجات" },
];

const EXPENSE_CATEGORIES = ["إيجار", "كهرباء", "رواتب", "قطع غيار", "صيانة المحل", "مواصلات", "تسويق", "أخرى"];

function ActionButtons({
  onEdit,
  onDelete,
}: {
  onEdit?: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-center gap-1" onClick={(event) => event.stopPropagation()}>
      {onEdit ? (
        <Button variant="ghost" size="icon" aria-label="تعديل" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      ) : null}
      <Button variant="ghost" size="icon" aria-label="حذف" className="text-rose-600 hover:bg-rose-50" onClick={onDelete}>
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

export function DeleteRecordsView() {
  const router = useRouter();
  const toast = useToast();
  const { hasPermission } = useAuth();
  const allowed = hasPermission("records.delete");

  const [tab, setTab] = useState<TabKey>("customer");
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);

  const [target, setTarget] = useState<{ kind: PurgeKind; id: string; label: string } | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseCategory, setExpenseCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseNotes, setExpenseNotes] = useState("");
  const [expenseErrors, setExpenseErrors] = useState<Record<string, string>>({});
  const [savingExpense, setSavingExpense] = useState(false);

  const customers = useList<Customer>("/api/customers", { q: debounced || undefined, archived: "0", limit: 20 }, allowed && tab === "customer");
  const invoices = useList<Invoice>("/api/invoices", { q: debounced || undefined, limit: 20 }, allowed && tab === "invoice");
  const repairs = useList<Repair>("/api/repairs", { q: debounced || undefined, limit: 20 }, allowed && tab === "repair");
  const payments = useList<Payment>("/api/payments", { limit: 20 }, allowed && tab === "payment");
  const expenses = useList<Expense>("/api/expenses", { limit: 20 }, allowed && tab === "expense");
  const devices = useList<Device>("/api/devices", { q: debounced || undefined, archived: "0", limit: 20 }, allowed && tab === "device");
  const products = useList<Product>("/api/products", { q: debounced || undefined, archived: "0", limit: 20 }, allowed && tab === "product");

  useEffect(() => {
    setQuery("");
  }, [tab]);

  useEffect(() => {
    if (tab === "customer") customers.reset();
    if (tab === "invoice") invoices.reset();
    if (tab === "repair") repairs.reset();
    if (tab === "device") devices.reset();
    if (tab === "product") products.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, tab]);

  function refreshCurrent() {
    if (tab === "customer") void customers.refresh();
    if (tab === "invoice") void invoices.refresh();
    if (tab === "repair") void repairs.refresh();
    if (tab === "payment") void payments.refresh();
    if (tab === "expense") void expenses.refresh();
    if (tab === "device") void devices.refresh();
    if (tab === "product") void products.refresh();
  }

  function openExpense(expense: Expense) {
    setEditingExpense(expense);
    setExpenseTitle(expense.title);
    setExpenseCategory(expense.category || EXPENSE_CATEGORIES[0]);
    setExpenseAmount(String(expense.amount ?? ""));
    setExpenseNotes(expense.notes ?? "");
    setExpenseErrors({});
  }

  async function saveExpense() {
    if (!editingExpense) return;
    setExpenseErrors({});
    if (!expenseTitle.trim()) {
      setExpenseErrors({ title: "بيان المصروف مطلوب." });
      return;
    }
    if (parseAmount(expenseAmount) <= 0) {
      setExpenseErrors({ amount: "يرجى إدخال مبلغ أكبر من صفر." });
      return;
    }
    setSavingExpense(true);
    try {
      await api.patch(`/api/expenses/${editingExpense.id}`, {
        title: expenseTitle.trim(),
        category: expenseCategory,
        amount: parseAmount(expenseAmount),
        notes: expenseNotes.trim(),
      });
      toast.success(SUCCESS_MESSAGES.updated);
      setEditingExpense(null);
      void expenses.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setExpenseErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSavingExpense(false);
    }
  }

  if (!allowed) {
    return <ForbiddenState />;
  }

  const searchPlaceholder =
    tab === "payment" || tab === "expense"
      ? "استخدم التبويبات الأخرى للبحث بالاسم أو الرقم"
      : "ابحث بالاسم أو الرقم أو الهاتف...";

  const customerColumns: Column<Customer>[] = [
    {
      key: "name",
      title: "العميل",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.name}</p>
          <p className="truncate text-xs text-ink-500" dir="ltr">
            {row.phone}
          </p>
        </div>
      ),
    },
    { key: "invoices", title: "فواتير", align: "center", hideOnMobile: true, render: (row) => row.invoicesCount ?? 0 },
    { key: "repairs", title: "صيانة", align: "center", hideOnMobile: true, render: (row) => row.repairsCount ?? 0 },
    { key: "due", title: "المتبقي", align: "center", render: (row) => formatMoney(row.totalDue ?? 0) },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons
          onEdit={() => setEditingCustomer(row)}
          onDelete={() => setTarget({ kind: "customer", id: row.id, label: row.name })}
        />
      ),
    },
  ];

  const invoiceColumns: Column<Invoice>[] = [
    {
      key: "number",
      title: "الفاتورة",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.number}</p>
          <p className="truncate text-xs text-ink-500">{row.customerName}</p>
        </div>
      ),
    },
    { key: "total", title: "الإجمالي", align: "center", render: (row) => formatMoney(row.total) },
    {
      key: "status",
      title: "الحالة",
      align: "center",
      render: (row) => (row.status === "ملغاة" ? <Badge tone="danger">ملغاة</Badge> : <Badge tone="brand">{row.status}</Badge>),
    },
    { key: "at", title: "التاريخ", align: "center", hideOnMobile: true, render: (row) => formatDateTime(row.createdAt) },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons
          onEdit={() => router.push(`/sales/${row.id}`)}
          onDelete={() => setTarget({ kind: "invoice", id: row.id, label: row.number })}
        />
      ),
    },
  ];

  const repairColumns: Column<Repair>[] = [
    {
      key: "number",
      title: "العملية",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.number}</p>
          <p className="truncate text-xs text-ink-500">
            {row.customerName} — {row.device?.deviceType ?? ""}
          </p>
        </div>
      ),
    },
    { key: "status", title: "الحالة", align: "center", render: (row) => <Badge tone="brand">{row.status}</Badge> },
    { key: "remaining", title: "المتبقي", align: "center", hideOnMobile: true, render: (row) => formatMoney(row.remaining) },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons
          onEdit={() => router.push(`/repairs/${row.id}`)}
          onDelete={() => setTarget({ kind: "repair", id: row.id, label: row.number })}
        />
      ),
    },
  ];

  const paymentColumns: Column<Payment>[] = [
    {
      key: "ref",
      title: "العملية",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">
            {row.refType} {row.refNumber}
          </p>
          <p className="truncate text-xs text-ink-500">{row.customerName}</p>
        </div>
      ),
    },
    { key: "amount", title: "المبلغ", align: "center", render: (row) => formatMoney(row.amount) },
    { key: "method", title: "الطريقة", align: "center", hideOnMobile: true, render: (row) => row.method },
    { key: "at", title: "التاريخ", align: "center", hideOnMobile: true, render: (row) => formatDateTime(row.at) },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons
          onEdit={() => router.push(row.refType === "فاتورة" ? `/sales/${row.refId}` : `/repairs/${row.refId}`)}
          onDelete={() => setTarget({ kind: "payment", id: row.id, label: `${row.amount} — ${row.refNumber}` })}
        />
      ),
    },
  ];

  const expenseColumns: Column<Expense>[] = [
    { key: "title", title: "البيان", render: (row) => <span className="font-bold text-ink-800">{row.title}</span> },
    { key: "category", title: "التصنيف", align: "center", hideOnMobile: true, render: (row) => row.category },
    { key: "amount", title: "المبلغ", align: "center", render: (row) => formatMoney(row.amount) },
    { key: "at", title: "التاريخ", align: "center", hideOnMobile: true, render: (row) => formatDateTime(row.at) },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons onEdit={() => openExpense(row)} onDelete={() => setTarget({ kind: "expense", id: row.id, label: row.title })} />
      ),
    },
  ];

  const deviceColumns: Column<Device>[] = [
    {
      key: "code",
      title: "الجهاز",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">
            {row.deviceType} — {row.code}
          </p>
          <p className="truncate text-xs text-ink-500">{row.customerName}</p>
        </div>
      ),
    },
    { key: "model", title: "الموديل", hideOnMobile: true, render: (row) => [row.brand, row.model].filter(Boolean).join(" ") || "—" },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons
          onEdit={() => router.push(`/devices/${row.id}`)}
          onDelete={() => setTarget({ kind: "device", id: row.id, label: `${row.code} — ${row.deviceType}` })}
        />
      ),
    },
  ];

  const productColumns: Column<Product>[] = [
    {
      key: "name",
      title: "المنتج",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.name}</p>
          <p className="truncate text-xs text-ink-500">{row.code}</p>
        </div>
      ),
    },
    { key: "qty", title: "الكمية", align: "center", render: (row) => row.quantity },
    { key: "price", title: "سعر البيع", align: "center", hideOnMobile: true, render: (row) => formatMoney(row.salePrice) },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <ActionButtons onEdit={() => setEditingProduct(row)} onDelete={() => setTarget({ kind: "product", id: row.id, label: row.name })} />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="حذف وتعديل"
        description="للمدير فقط. يمكنك تعديل أي بيانات أو حذفها نهائيًا. الحذف لا يمكن التراجع عنه."
        icon={<Trash2 className="size-5" aria-hidden />}
      />

      <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-800">
        حذف العميل يمسح فواتيره وصياناته وأجهزته معه. حذف فاتورة غير ملغاة يُرجع الكميات إلى المخزن. اكتب كلمة «حذف» قبل التأكيد.
      </p>

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-ink-200 p-3">
          <Tabs tabs={TABS} active={tab} onChange={setTab} />
          {tab !== "payment" && tab !== "expense" ? (
            <SearchInput value={query} onChange={setQuery} placeholder={searchPlaceholder} />
          ) : (
            <p className="text-xs text-ink-500">{searchPlaceholder}</p>
          )}
        </div>

        {tab === "customer" ? (
          <>
            <DataTable
              columns={customerColumns}
              rows={customers.items}
              rowKey={(row) => row.id}
              loading={customers.loading}
              error={customers.error}
              onRetry={() => void customers.refresh()}
              emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.customers}
              onRowClick={(row) => router.push(`/customers/${row.id}`)}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">{row.name}</p>
                    <p className="truncate text-xs text-ink-500" dir="ltr">
                      {row.phone}
                    </p>
                  </div>
                  <ActionButtons
                    onEdit={() => setEditingCustomer(row)}
                    onDelete={() => setTarget({ kind: "customer", id: row.id, label: row.name })}
                  />
                </div>
              )}
            />
            <Pagination page={customers.page} hasNext={customers.hasNext} onNext={customers.next} onPrevious={customers.previous} loading={customers.loading} />
          </>
        ) : null}

        {tab === "invoice" ? (
          <>
            <DataTable
              columns={invoiceColumns}
              rows={invoices.items}
              rowKey={(row) => row.id}
              loading={invoices.loading}
              error={invoices.error}
              onRetry={() => void invoices.refresh()}
              emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.invoices}
              onRowClick={(row) => router.push(`/sales/${row.id}`)}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">{row.number}</p>
                    <p className="truncate text-xs text-ink-500">{row.customerName}</p>
                  </div>
                  <ActionButtons
                    onEdit={() => router.push(`/sales/${row.id}`)}
                    onDelete={() => setTarget({ kind: "invoice", id: row.id, label: row.number })}
                  />
                </div>
              )}
            />
            <Pagination page={invoices.page} hasNext={invoices.hasNext} onNext={invoices.next} onPrevious={invoices.previous} loading={invoices.loading} />
          </>
        ) : null}

        {tab === "repair" ? (
          <>
            <DataTable
              columns={repairColumns}
              rows={repairs.items}
              rowKey={(row) => row.id}
              loading={repairs.loading}
              error={repairs.error}
              onRetry={() => void repairs.refresh()}
              emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.repairs}
              onRowClick={(row) => router.push(`/repairs/${row.id}`)}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">{row.number}</p>
                    <p className="truncate text-xs text-ink-500">{row.customerName}</p>
                  </div>
                  <ActionButtons
                    onEdit={() => router.push(`/repairs/${row.id}`)}
                    onDelete={() => setTarget({ kind: "repair", id: row.id, label: row.number })}
                  />
                </div>
              )}
            />
            <Pagination page={repairs.page} hasNext={repairs.hasNext} onNext={repairs.next} onPrevious={repairs.previous} loading={repairs.loading} />
          </>
        ) : null}

        {tab === "payment" ? (
          <>
            <DataTable
              columns={paymentColumns}
              rows={payments.items}
              rowKey={(row) => row.id}
              loading={payments.loading}
              error={payments.error}
              onRetry={() => void payments.refresh()}
              emptyMessage={EMPTY_MESSAGES.payments}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">
                      {row.refType} {row.refNumber}
                    </p>
                    <p className="truncate text-xs text-ink-500">{formatMoney(row.amount)}</p>
                  </div>
                  <ActionButtons
                    onEdit={() => router.push(row.refType === "فاتورة" ? `/sales/${row.refId}` : `/repairs/${row.refId}`)}
                    onDelete={() => setTarget({ kind: "payment", id: row.id, label: `${row.amount} — ${row.refNumber}` })}
                  />
                </div>
              )}
            />
            <Pagination page={payments.page} hasNext={payments.hasNext} onNext={payments.next} onPrevious={payments.previous} loading={payments.loading} />
          </>
        ) : null}

        {tab === "expense" ? (
          <>
            <DataTable
              columns={expenseColumns}
              rows={expenses.items}
              rowKey={(row) => row.id}
              loading={expenses.loading}
              error={expenses.error}
              onRetry={() => void expenses.refresh()}
              emptyMessage={EMPTY_MESSAGES.generic}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">{row.title}</p>
                    <p className="truncate text-xs text-ink-500">{formatMoney(row.amount)}</p>
                  </div>
                  <ActionButtons onEdit={() => openExpense(row)} onDelete={() => setTarget({ kind: "expense", id: row.id, label: row.title })} />
                </div>
              )}
            />
            <Pagination page={expenses.page} hasNext={expenses.hasNext} onNext={expenses.next} onPrevious={expenses.previous} loading={expenses.loading} />
          </>
        ) : null}

        {tab === "device" ? (
          <>
            <DataTable
              columns={deviceColumns}
              rows={devices.items}
              rowKey={(row) => row.id}
              loading={devices.loading}
              error={devices.error}
              onRetry={() => void devices.refresh()}
              emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.devices}
              onRowClick={(row) => router.push(`/devices/${row.id}`)}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">{row.deviceType}</p>
                    <p className="truncate text-xs text-ink-500">{row.customerName}</p>
                  </div>
                  <ActionButtons
                    onEdit={() => router.push(`/devices/${row.id}`)}
                    onDelete={() => setTarget({ kind: "device", id: row.id, label: `${row.code} — ${row.deviceType}` })}
                  />
                </div>
              )}
            />
            <Pagination page={devices.page} hasNext={devices.hasNext} onNext={devices.next} onPrevious={devices.previous} loading={devices.loading} />
          </>
        ) : null}

        {tab === "product" ? (
          <>
            <DataTable
              columns={productColumns}
              rows={products.items}
              rowKey={(row) => row.id}
              loading={products.loading}
              error={products.error}
              onRetry={() => void products.refresh()}
              emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.products}
              onRowClick={(row) => router.push(`/products/${row.id}`)}
              mobileCard={(row) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-800">{row.name}</p>
                    <p className="truncate text-xs text-ink-500">{row.code}</p>
                  </div>
                  <ActionButtons onEdit={() => setEditingProduct(row)} onDelete={() => setTarget({ kind: "product", id: row.id, label: row.name })} />
                </div>
              )}
            />
            <Pagination page={products.page} hasNext={products.hasNext} onNext={products.next} onPrevious={products.previous} loading={products.loading} />
          </>
        ) : null}
      </Card>

      <PurgeDialog
        open={Boolean(target)}
        kind={target?.kind ?? null}
        id={target?.id ?? null}
        fallbackLabel={target?.label}
        onClose={() => setTarget(null)}
        onDeleted={refreshCurrent}
      />

      <CustomerFormModal
        open={Boolean(editingCustomer)}
        onClose={() => setEditingCustomer(null)}
        customer={editingCustomer}
        onSaved={() => void customers.refresh()}
      />

      <ProductFormModal
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        product={editingProduct}
        onSaved={() => void products.refresh()}
      />

      <Modal
        open={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        title="تعديل مصروف"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingExpense(null)} disabled={savingExpense}>
              إلغاء
            </Button>
            <Button onClick={() => void saveExpense()} loading={savingExpense}>
              حفظ
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextInput label="البيان" value={expenseTitle} onChange={(event) => setExpenseTitle(event.target.value)} error={expenseErrors.title} required />
          <SelectInput
            label="التصنيف"
            value={expenseCategory}
            onChange={(event) => setExpenseCategory(event.target.value)}
            options={EXPENSE_CATEGORIES.map((item) => ({ value: item, label: item }))}
          />
          <TextInput
            label="المبلغ"
            value={expenseAmount}
            onChange={(event) => setExpenseAmount(event.target.value)}
            inputMode="decimal"
            error={expenseErrors.amount}
            required
          />
          <TextArea label="ملاحظات" value={expenseNotes} onChange={(event) => setExpenseNotes(event.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
