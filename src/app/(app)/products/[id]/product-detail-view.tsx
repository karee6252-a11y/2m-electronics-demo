"use client";

import { ArrowRight, Pencil, Trash2, Warehouse } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";

import { PurgeDialog } from "@/components/admin/purge-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Badge, Card, InfoRow, PageHeader } from "@/components/ui/misc";
import { errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import type { Product, StockMovement } from "@/lib/types";

import { ProductFormModal } from "../product-form";
import { StockAdjustModal } from "../../stock/stock-adjust-modal";

export function ProductDetailView({ productId }: { productId: string }) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canSeeCost = hasPermission("products.viewCost");

  const [editOpen, setEditOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, error, isLoading, mutate } = useSWR<{ product: Product; movements: StockMovement[] }>(
    `/api/products/${productId}`,
  );

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data) return <ErrorState message="المنتج غير موجود." />;

  const { product } = data;
  const low = product.minQuantity > 0 && product.quantity <= product.minQuantity;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={product.name}
        description={`${product.code}${product.barcode ? ` — ${product.barcode}` : ""}`}
        actions={
          <>
            <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
              رجوع
            </Button>
            {hasPermission("stock.adjust") ? (
              <Button variant="secondary" icon={<Warehouse className="size-4" aria-hidden />} onClick={() => setAdjustOpen(true)}>
                حركة مخزن
              </Button>
            ) : null}
            {hasPermission("products.update") ? (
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

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="بيانات المنتج" className="lg:col-span-2">
          <div className="grid gap-x-6 sm:grid-cols-2">
            <InfoRow label="رمز المنتج" value={product.code} />
            <InfoRow label="الباركود" value={product.barcode ? <span dir="ltr">{product.barcode}</span> : "—"} />
            <InfoRow label="التصنيف" value={product.category} />
            <InfoRow label="الشركة المصنعة" value={product.brand} />
            <InfoRow label="الموديل" value={product.model} />
            <InfoRow label="وحدة القياس" value={product.unit} />
            <InfoRow
              label="الكمية الحالية"
              value={
                <span className="flex items-center justify-end gap-2">
                  <span className="font-bold">{formatNumber(product.quantity)}</span>
                  {low ? <Badge tone="danger">منخفض</Badge> : null}
                </span>
              }
            />
            <InfoRow label="الحد الأدنى للمخزون" value={formatNumber(product.minQuantity)} />
            {canSeeCost ? <InfoRow label="سعر التكلفة" value={formatMoney(product.costPrice ?? 0)} /> : null}
            {canSeeCost ? <InfoRow label="سعر الجملة" value={formatMoney(product.wholesalePrice ?? 0)} /> : null}
            <InfoRow label="سعر البيع" value={<span className="font-bold text-brand-700">{formatMoney(product.salePrice)}</span>} />
            {canSeeCost ? (
              <InfoRow
                label="قيمة المخزون بالتكلفة"
                value={formatMoney((product.costPrice ?? 0) * product.quantity)}
              />
            ) : null}
            <InfoRow label="المورد" value={product.supplierName} />
            <InfoRow label="مكان التخزين" value={product.location} />
            <InfoRow label="الوصف" value={product.description} />
            <InfoRow label="ملاحظات" value={product.notes} />
          </div>
        </Card>

        <Card title="آخر حركات المخزن" padded={false}>
          {data.movements.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink-500">لا توجد حركات مسجّلة لهذا المنتج.</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {data.movements.map((movement) => (
                <li key={movement.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={movement.quantityAfter >= movement.quantityBefore ? "success" : "warning"}>
                      {movement.type}
                    </Badge>
                    <span className="text-sm font-bold text-ink-800">
                      {formatNumber(movement.quantityBefore)} ← {formatNumber(movement.quantityAfter)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-500">
                    {movement.byName} — {formatDateTime(movement.at)}
                  </p>
                  {movement.reason ? <p className="text-xs text-ink-600">{movement.reason}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <ProductFormModal open={editOpen} onClose={() => setEditOpen(false)} product={product} onSaved={() => void mutate()} />
      <StockAdjustModal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        product={product}
        onSaved={() => void mutate()}
      />
      <PurgeDialog
        open={deleteOpen}
        kind="product"
        id={productId}
        fallbackLabel={product.name}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.push("/products")}
      />
    </div>
  );
}
