"use client";

import { Package, Pencil, Plus, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";

import { ProductFormModal } from "@/app/(app)/products/product-form";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectInput } from "@/components/ui/field";
import { ForbiddenState } from "@/components/ui/feedback";
import { Badge, Card, PageHeader, Pagination, SearchInput, StatCard, Tabs, useDebounced } from "@/components/ui/misc";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import { STOCK_MOVEMENT_TYPES, type Product, type StockMovement } from "@/lib/types";

import { StockAdjustModal } from "./stock-adjust-modal";

interface StockSummary {
  productsCount: number;
  totalQuantity: number;
  wholesaleValue: number;
  costValue: number;
  saleValue: number;
  lowStockCount: number;
}

type StockTab = "inventory" | "movements";

export function StockView() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canView = hasPermission("stock.view");

  const [tab, setTab] = useState<StockTab>("inventory");
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [movementType, setMovementType] = useState("");

  const debounced = useDebounced(query);
  const products = useList<Product>(
    "/api/products",
    {
      q: debounced || undefined,
      archived: "0",
      lowStock: lowOnly ? "1" : undefined,
      limit: 20,
    },
    canView && tab === "inventory",
  );
  const movements = useList<StockMovement>(
    "/api/stock/movements",
    { status: movementType || undefined, limit: 20 },
    canView && tab === "movements",
  );
  const { data: summary, mutate: refreshSummary } = useSWR<StockSummary>(canView ? "/api/stock/summary" : null);

  useEffect(() => {
    products.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, lowOnly]);

  useEffect(() => {
    movements.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movementType]);

  if (!canView) return <ForbiddenState />;

  const inventoryColumns: Column<Product>[] = [
    {
      key: "name",
      title: "الصنف",
      render: (row) => (
        <Link href={`/products/${row.id}`} className="min-w-0 font-semibold text-brand-700">
          <span className="block truncate">{row.name}</span>
          <span className="block truncate text-xs font-normal text-ink-500">
            {row.code}
            {row.barcode ? ` — ${row.barcode}` : ""}
          </span>
        </Link>
      ),
    },
    {
      key: "quantity",
      title: "الكمية",
      align: "center",
      render: (row) => (
        <span className="inline-flex flex-col items-center">
          <span className="font-bold">{formatNumber(row.quantity)}</span>
          {row.minQuantity > 0 && row.quantity <= row.minQuantity ? <Badge tone="danger">منخفض</Badge> : null}
        </span>
      ),
    },
    {
      key: "wholesalePrice",
      title: "سعر الجملة",
      align: "center",
      render: (row) => <span className="font-bold text-ink-800">{formatMoney(row.wholesalePrice ?? 0)}</span>,
    },
    {
      key: "wholesaleValue",
      title: "قيمة الجملة",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatMoney((row.wholesalePrice ?? 0) * row.quantity),
    },
    {
      key: "costPrice",
      title: "سعر التكلفة",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatMoney(row.costPrice ?? 0),
    },
    {
      key: "salePrice",
      title: "سعر البيع",
      align: "center",
      hideOnMobile: true,
      render: (row) => formatMoney(row.salePrice),
    },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <div className="flex items-center justify-center gap-1" onClick={(event) => event.stopPropagation()}>
          {hasPermission("stock.adjust") ? (
            <Button variant="ghost" size="icon" aria-label="تعديل الكمية" onClick={() => setAdjustProduct(row)}>
              <Warehouse className="size-4" aria-hidden />
            </Button>
          ) : null}
          {hasPermission("products.update") ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label="تعديل الصنف والأسعار"
              onClick={() => {
                setEditing(row);
                setFormOpen(true);
              }}
            >
              <Pencil className="size-4" aria-hidden />
              تعديل
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const movementColumns: Column<StockMovement>[] = [
    {
      key: "product",
      title: "المنتج",
      render: (row) => (
        <Link href={`/products/${row.productId}`} className="min-w-0 font-semibold text-brand-700">
          <span className="block truncate">{row.productName}</span>
          <span className="block truncate text-xs font-normal text-ink-500">{row.productCode}</span>
        </Link>
      ),
    },
    {
      key: "type",
      title: "نوع الحركة",
      align: "center",
      render: (row) => (
        <Badge tone={row.quantityAfter >= row.quantityBefore ? "success" : "warning"}>{row.type}</Badge>
      ),
    },
    { key: "quantity", title: "الكمية", align: "center", render: (row) => formatNumber(row.quantity) },
    {
      key: "balance",
      title: "الرصيد",
      align: "center",
      render: (row) => `${formatNumber(row.quantityBefore)} ← ${formatNumber(row.quantityAfter)}`,
    },
    { key: "reason", title: "السبب", hideOnMobile: true, render: (row) => row.reason || "—" },
    {
      key: "ref",
      title: "العملية المرتبطة",
      align: "center",
      hideOnMobile: true,
      render: (row) => row.refNumber || "—",
    },
    { key: "user", title: "المستخدم", hideOnMobile: true, render: (row) => row.byName },
    { key: "at", title: "التاريخ والوقت", align: "center", render: (row) => formatDateTime(row.at) },
  ];

  function refreshAll() {
    void products.refresh();
    void refreshSummary();
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="المخزون"
        description="سجل الأصناف بأسعار الجملة. هذه الصفحة ظاهرة للمدير فقط."
        icon={<Warehouse className="size-5" aria-hidden />}
        actions={
          hasPermission("products.create") ? (
            <Button
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              إضافة صنف
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="عدد الأصناف"
          value={formatNumber(summary?.productsCount ?? 0)}
          icon={<Package className="size-5" aria-hidden />}
        />
        <StatCard
          label="إجمالي الكميات"
          value={formatNumber(summary?.totalQuantity ?? 0)}
          icon={<Warehouse className="size-5" aria-hidden />}
          tone="info"
        />
        <StatCard
          label="قيمة المخزون بالجملة"
          value={formatMoney(summary?.wholesaleValue ?? 0)}
          hint={`بالتكلفة: ${formatMoney(summary?.costValue ?? 0)}`}
          tone="warning"
        />
        <StatCard
          label="أصناف منخفضة"
          value={formatNumber(summary?.lowStockCount ?? 0)}
          hint={`قيمة البيع: ${formatMoney(summary?.saleValue ?? 0)}`}
          tone={(summary?.lowStockCount ?? 0) > 0 ? "danger" : "success"}
        />
      </div>

      <Tabs
        tabs={[
          { key: "inventory", label: "سجل المخزون" },
          { key: "movements", label: "حركات المخزن" },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "inventory" ? (
        <Card padded={false}>
          <div className="flex flex-col gap-3 border-b border-ink-200 p-3 sm:flex-row sm:items-end">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="ابحث باسم الصنف أو الرمز أو الباركود..."
              className="flex-1"
            />
            <Button variant={lowOnly ? "primary" : "outline"} size="sm" onClick={() => setLowOnly((current) => !current)}>
              {lowOnly ? "عرض الكل" : "المنخفض فقط"}
            </Button>
          </div>

          <DataTable
            columns={inventoryColumns}
            rows={products.items}
            rowKey={(row) => row.id}
            loading={products.loading}
            error={products.error}
            onRetry={() => void products.refresh()}
            emptyMessage={debounced ? EMPTY_MESSAGES.search : EMPTY_MESSAGES.products}
            onRowClick={(row) => router.push(`/products/${row.id}`)}
            mobileCard={(row) => (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-bold text-ink-800">{row.name}</p>
                  {row.minQuantity > 0 && row.quantity <= row.minQuantity ? <Badge tone="danger">منخفض</Badge> : null}
                </div>
                <p className="text-xs text-ink-500">
                  الكمية: {formatNumber(row.quantity)} {row.unit}
                </p>
                <p className="text-sm font-bold text-ink-800">سعر الجملة: {formatMoney(row.wholesalePrice ?? 0)}</p>
                <p className="text-xs text-ink-500">
                  تكلفة: {formatMoney(row.costPrice ?? 0)} — بيع: {formatMoney(row.salePrice)}
                </p>
                <div className="flex items-center gap-2 pt-1" onClick={(event) => event.stopPropagation()}>
                  {hasPermission("stock.adjust") ? (
                    <Button variant="outline" size="sm" onClick={() => setAdjustProduct(row)}>
                      كمية
                    </Button>
                  ) : null}
                  {hasPermission("products.update") ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditing(row);
                        setFormOpen(true);
                      }}
                    >
                      تعديل الأسعار
                    </Button>
                  ) : null}
                </div>
              </div>
            )}
          />

          <Pagination
            page={products.page}
            hasNext={products.hasNext}
            onNext={products.next}
            onPrevious={products.previous}
            loading={products.loading}
          />
        </Card>
      ) : (
        <Card padded={false}>
          <div className="border-b border-ink-200 p-3">
            <SelectInput
              label="تصفية حسب نوع الحركة"
              value={movementType}
              onChange={(event) => setMovementType(event.target.value)}
              placeholder="كل الحركات"
              options={STOCK_MOVEMENT_TYPES.map((item) => ({ value: item, label: item }))}
              wrapperClassName="sm:w-64"
            />
          </div>

          <DataTable
            columns={movementColumns}
            rows={movements.items}
            rowKey={(row) => row.id}
            loading={movements.loading}
            error={movements.error}
            onRetry={() => void movements.refresh()}
            emptyMessage={EMPTY_MESSAGES.generic}
            mobileCard={(row) => (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-bold text-ink-800">{row.productName}</p>
                  <Badge tone={row.quantityAfter >= row.quantityBefore ? "success" : "warning"}>{row.type}</Badge>
                </div>
                <p className="text-xs text-ink-600">
                  {formatNumber(row.quantityBefore)} ← {formatNumber(row.quantityAfter)} — {row.byName}
                </p>
                <p className="text-xs text-ink-500">{formatDateTime(row.at)}</p>
              </div>
            )}
          />

          <Pagination
            page={movements.page}
            hasNext={movements.hasNext}
            onNext={movements.next}
            onPrevious={movements.previous}
            loading={movements.loading}
          />
        </Card>
      )}

      <ProductFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        product={editing}
        onSaved={refreshAll}
      />

      <StockAdjustModal
        open={Boolean(adjustProduct)}
        onClose={() => setAdjustProduct(null)}
        product={adjustProduct}
        onSaved={() => {
          setAdjustProduct(null);
          refreshAll();
        }}
      />
    </div>
  );
}
