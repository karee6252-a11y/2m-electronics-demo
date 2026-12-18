"use client";

import { Archive, ArchiveRestore, Pencil, Plus, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog } from "@/components/ui/modal";
import { Badge, Card, PageHeader, Pagination, SearchInput, Tabs, useDebounced } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatMoney, formatShortDate } from "@/lib/format";
import { EMPTY_MESSAGES, SUCCESS_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Customer } from "@/lib/types";

import { CustomerFormModal } from "./customer-form";

export function CustomersView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { hasPermission } = useAuth();

  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState<"0" | "1">("0");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Customer | null>(null);
  const [archiving, setArchiving] = useState(false);

  const debouncedQuery = useDebounced(query);
  const list = useList<Customer>("/api/customers", { q: debouncedQuery || undefined, archived, limit: 20 });

  useEffect(() => {
    if (searchParams.get("new") === "1" && hasPermission("customers.create")) {
      setEditing(null);
      setFormOpen(true);
      router.replace("/customers");
    }
  }, [hasPermission, router, searchParams]);

  useEffect(() => {
    list.reset();
    // إعادة الترقيم عند تغيير البحث أو التبويب
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, archived]);

  async function toggleArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await api.post(`/api/customers/${archiveTarget.id}/archive`, { archived: !archiveTarget.archived });
      toast.success(archiveTarget.archived ? SUCCESS_MESSAGES.restored : SUCCESS_MESSAGES.archived);
      setArchiveTarget(null);
      void list.refresh();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setArchiving(false);
    }
  }

  const columns: Column<Customer>[] = [
    {
      key: "name",
      title: "اسم العميل",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.name}</p>
          <p className="truncate text-xs text-ink-500">{row.code}</p>
        </div>
      ),
    },
    {
      key: "phone",
      title: "رقم الهاتف",
      render: (row) => (
        <span dir="ltr" className="font-medium">
          {row.phone}
        </span>
      ),
    },
    { key: "devices", title: "الأجهزة", align: "center", hideOnMobile: true, render: (row) => row.devicesCount ?? 0 },
    { key: "invoices", title: "الفواتير", align: "center", hideOnMobile: true, render: (row) => row.invoicesCount ?? 0 },
    {
      key: "totalSales",
      title: "إجمالي المبيعات",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatMoney(row.totalSales ?? 0),
    },
    {
      key: "totalDue",
      title: "المتبقي",
      align: "center",
      render: (row) =>
        (row.totalDue ?? 0) > 0 ? (
          <Badge tone="warning">{formatMoney(row.totalDue)}</Badge>
        ) : (
          <Badge tone="success">لا يوجد</Badge>
        ),
    },
    {
      key: "createdAt",
      title: "تاريخ الإضافة",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatShortDate(row.createdAt),
    },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <div className="flex items-center justify-center gap-1" onClick={(event) => event.stopPropagation()}>
          {hasPermission("customers.update") ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="تعديل"
              onClick={() => {
                setEditing(row);
                setFormOpen(true);
              }}
            >
              <Pencil className="size-4" aria-hidden />
            </Button>
          ) : null}
          {hasPermission("customers.archive") ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={row.archived ? "إعادة تفعيل" : "أرشفة"}
              onClick={() => setArchiveTarget(row)}
            >
              {row.archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="العملاء"
        description="إدارة بيانات العملاء ومتابعة تعاملاتهم."
        icon={<Users className="size-5" aria-hidden />}
        actions={
          hasPermission("customers.create") ? (
            <Button
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              إضافة عميل
            </Button>
          ) : null
        }
      />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-ink-200 p-3 sm:flex-row sm:items-center">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="ابحث بالاسم أو رقم الهاتف أو الكود..."
            className="flex-1"
          />
          {hasPermission("customers.archive") ? (
            <Tabs
              tabs={[
                { key: "0", label: "العملاء الحاليون" },
                { key: "1", label: "المؤرشفون" },
              ]}
              active={archived}
              onChange={(key) => setArchived(key)}
            />
          ) : null}
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={debouncedQuery ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.customers}
          onRowClick={(row) => router.push(`/customers/${row.id}`)}
          mobileCard={(row) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-800">{row.name}</p>
                <p className="truncate text-xs text-ink-500" dir="ltr">
                  {row.phone}
                </p>
              </div>
              <div className="shrink-0 text-end">
                <p className="text-xs text-ink-500">{formatMoney(row.totalSales ?? 0)}</p>
                {(row.totalDue ?? 0) > 0 ? <Badge tone="warning">متبقي {formatMoney(row.totalDue)}</Badge> : null}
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

      <CustomerFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        customer={editing}
        onSaved={() => void list.refresh()}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? "إعادة تفعيل العميل" : "أرشفة العميل"}
        message={
          archiveTarget?.archived
            ? `هل تريد إعادة تفعيل العميل "${archiveTarget?.name}"؟`
            : `سيتم نقل العميل "${archiveTarget?.name}" إلى الأرشيف مع الاحتفاظ بكامل بياناته وتعاملاته. هل تريد المتابعة؟`
        }
        confirmLabel={archiveTarget?.archived ? "إعادة التفعيل" : "أرشفة"}
        danger={!archiveTarget?.archived}
        loading={archiving}
        onConfirm={() => void toggleArchive()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
