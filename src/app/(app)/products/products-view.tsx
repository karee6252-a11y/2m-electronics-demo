"use client";

import { Archive, ArchiveRestore, Package, Pencil, Plus, ScanLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { BarcodeScannerModal } from "@/components/scanner/barcode-scanner";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog } from "@/components/ui/modal";
import { Badge, Card, PageHeader, Pagination, SearchInput, Tabs, useDebounced } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatMoney, formatNumber } from "@/lib/format";
import { EMPTY_MESSAGES, SUCCESS_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { Product } from "@/lib/types";

import { ProductFormModal } from "./product-form";

export function ProductsView() {
  const router = useRouter();
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canSeeCost = hasPermission("products.viewCost");

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "archived">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiving, setArchiving] = useState(false);

  const debounced = useDebounced(query);
  const list = useList<Product>("/api/products", {
    q: debounced || undefined,
    archived: filter === "archived" ? "1" : "0",
    lowStock: filter === "low" ? "1" : undefined,
    limit: 20,
  });

  useEffect(() => {
    list.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, filter]);

  async function toggleArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await api.post(`/api/products/${archiveTarget.id}/archive`, { archived: !archiveTarget.archived });
      toast.success(archiveTarget.archived ? SUCCESS_MESSAGES.restored : SUCCESS_MESSAGES.archived);
      setArchiveTarget(null);
      void list.refresh();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setArchiving(false);
    }
  }

  const columns: Column<Product>[] = [
    {
      key: "name",
      title: "المنتج",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.name}</p>
          <p className="truncate text-xs text-ink-500">
            {row.code}
            {row.barcode ? ` — ${row.barcode}` : ""}
          </p>
        </div>
      ),
    },
    { key: "category", title: "التصنيف", hideOnMobile: true, render: (row) => row.category || "—" },
    {
      key: "quantity",
      title: "الكمية",
      align: "center",
      render: (row) => (
        <span className="inline-flex flex-col items-center">
          <span className="font-bold">{formatNumber(row.quantity)}</span>
          {row.minQuantity > 0 && row.quantity <= row.minQuantity ? (
            <Badge tone="danger">منخفض</Badge>
          ) : null}
        </span>
      ),
    },
    ...(canSeeCost
      ? [
          {
            key: "costPrice",
            title: "سعر التكلفة",
            align: "center" as const,
            hideOnMobile: true,
            render: (row: Product) => formatMoney(row.costPrice ?? 0),
          },
          {
            key: "wholesalePrice",
            title: "سعر الجملة",
            align: "center" as const,
            hideOnMobile: true,
            render: (row: Product) => formatMoney(row.wholesalePrice ?? 0),
          },
        ]
      : []),
    { key: "salePrice", title: "سعر البيع", align: "center", render: (row) => formatMoney(row.salePrice) },
    { key: "unit", title: "الوحدة", align: "center", hideOnMobile: true, render: (row) => row.unit },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <div className="flex items-center justify-center gap-1" onClick={(event) => event.stopPropagation()}>
          {hasPermission("products.update") ? (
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
          {hasPermission("products.archive") ? (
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
        title="المنتجات"
        description={canSeeCost ? "إدارة المنتجات والأسعار والكميات." : "عرض المنتجات المتاحة للبيع."}
        icon={<Package className="size-5" aria-hidden />}
        actions={
          hasPermission("products.create") ? (
            <Button
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              إضافة منتج
            </Button>
          ) : null
        }
      />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-ink-200 p-3 lg:flex-row lg:items-center">
          <div className="flex flex-1 items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="ابحث بالاسم أو الرمز أو الباركود..." className="flex-1" />
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="مسح باركود"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-ink-200 text-ink-600 transition hover:border-brand-300 hover:text-brand-700"
            >
              <ScanLine className="size-5" aria-hidden />
            </button>
          </div>
          <Tabs
            tabs={[
              { key: "all", label: "الكل" },
              { key: "low", label: "منخفض المخزون" },
              ...(hasPermission("products.archive") ? [{ key: "archived" as const, label: "المؤرشفة" }] : []),
            ]}
            active={filter}
            onChange={(key) => setFilter(key)}
          />
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.refresh()}
          emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.products}
          onRowClick={(row) => router.push(`/products/${row.id}`)}
          mobileCard={(row) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-800">{row.name}</p>
                <p className="truncate text-xs text-ink-500">
                  {row.code} — المتاح: {formatNumber(row.quantity)} {row.unit}
                </p>
              </div>
              <span className="shrink-0 font-bold text-brand-700">{formatMoney(row.salePrice)}</span>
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

      <ProductFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        product={editing}
        onSaved={() => void list.refresh()}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          setQuery(code);
        }}
        title="مسح باركود المنتج"
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived ? "إعادة تفعيل المنتج" : "أرشفة المنتج"}
        message={
          archiveTarget?.archived
            ? `هل تريد إعادة تفعيل المنتج "${archiveTarget?.name}"؟`
            : `سيتم نقل المنتج "${archiveTarget?.name}" إلى الأرشيف ولن يظهر في شاشة البيع. هل تريد المتابعة؟`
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
