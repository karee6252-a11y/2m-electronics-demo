"use client";

import { ArrowRight, ScanLine, ShoppingCart, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { BarcodeScannerModal } from "@/components/scanner/barcode-scanner";
import { Button } from "@/components/ui/button";
import { CheckboxInput, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/feedback";
import { Card, PageHeader, SearchInput, SectionTitle, useDebounced } from "@/components/ui/misc";
import { ApiError, api, buildQuery, errorMessage } from "@/lib/api-client";
import { formatMoney, formatNumber, parseAmount } from "@/lib/format";
import { isFinancialKey } from "@/lib/swr-invalidate";
import {
  PAYMENT_METHODS,
  type Paginated,
  type PaymentMethod,
  type Product,
  type PurchaseInvoice,
  type Supplier,
} from "@/lib/types";

interface PurchaseLine {
  productId: string;
  code: string;
  name: string;
  unit: string;
  currentQuantity: number;
  quantity: number;
  unitCost: number;
}

function newRequestId(): string {
  return globalThis.crypto.randomUUID().replace(/-/g, "");
}

export function NewPurchaseView() {
  const router = useRouter();
  const toast = useToast();
  const { hasPermission } = useAuth();
  const { mutate: globalMutate } = useSWRConfig();

  // معرّف ثابت لهذه الفاتورة: لو الحفظ اتبعت مرتين، الخادم يسجّلها مرة واحدة بس.
  const [requestId, setRequestId] = useState(newRequestId);
  const [supplierQuery, setSupplierQuery] = useState("");
  const debouncedSupplier = useDebounced(supplierQuery);
  const [supplierId, setSupplierId] = useState("");
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("نقدي");
  const [updateCostPrice, setUpdateCostPrice] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const allowed = hasPermission("purchases.create");

  const { data: suppliers } = useSWR<Paginated<Supplier>>(
    allowed
      ? `/api/suppliers${buildQuery({ q: debouncedSupplier.trim().length >= 2 ? debouncedSupplier.trim() : undefined, limit: 50 })}`
      : null,
  );
  const { data: products, isLoading } = useSWR<Paginated<Product>>(
    allowed
      ? `/api/products${buildQuery({ q: debounced.trim().length >= 2 ? debounced.trim() : undefined, limit: 12 })}`
      : null,
  );

  const supplierOptions = useMemo(() => {
    const items = suppliers?.items ?? [];
    return items.map((supplier) => ({
      value: supplier.id,
      label: supplier.remaining > 0 ? `${supplier.name} — مستحق له ${formatMoney(supplier.remaining)}` : supplier.name,
    }));
  }, [suppliers]);
  const selectedSupplier = suppliers?.items.find((supplier) => supplier.id === supplierId);

  const addProduct = useCallback(
    (product: Product) => {
      setLines((current) => {
        if (current.some((line) => line.productId === product.id)) {
          toast.info(`"${product.name}" موجود في الفاتورة بالفعل — عدّل الكمية من السطر.`);
          return current;
        }
        return [
          ...current,
          {
            productId: product.id,
            code: product.code,
            name: product.name,
            unit: product.unit,
            currentQuantity: product.quantity,
            quantity: 1,
            unitCost: Number(product.costPrice ?? 0),
          },
        ];
      });
    },
    [toast],
  );

  async function handleScan(code: string) {
    setScannerOpen(false);
    try {
      const result = await api.get<Paginated<Product>>(`/api/products${buildQuery({ q: code, limit: 5 })}`);
      const match =
        result.items.find((product) => product.barcode === code || product.code === code) ?? result.items[0];
      if (!match) {
        toast.error("لا يوجد منتج مطابق لهذا الرمز.");
        return;
      }
      addProduct(match);
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  function updateLine(productId: string, patch: Partial<PurchaseLine>) {
    setLines((current) => current.map((line) => (line.productId === productId ? { ...line, ...patch } : line)));
  }

  const totals = useMemo(() => {
    const total = lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
    const quantity = lines.reduce((sum, line) => sum + line.quantity, 0);
    const paidAmount = parseAmount(paid);
    return { total, quantity, paid: paidAmount, remaining: Math.max(0, total - paidAmount) };
  }, [lines, paid]);

  if (!allowed) return <ErrorState message="تسجيل فواتير المشتريات متاح للمدير فقط." />;

  async function submit() {
    if (saving) return;
    setErrors({});
    if (!supplierId) {
      setErrors({ supplierId: "يرجى اختيار المورد." });
      toast.error("يرجى اختيار المورد.");
      return;
    }
    if (lines.length === 0) {
      toast.error("يجب إضافة صنف واحد على الأقل إلى فاتورة المشتريات.");
      return;
    }
    if (lines.some((line) => line.quantity < 1)) {
      toast.error("كل صنف لازم كميته تكون ١ على الأقل.");
      return;
    }
    if (totals.paid > totals.total) {
      setErrors({ paid: "المدفوع أكبر من إجمالي الفاتورة." });
      return;
    }

    setSaving(true);
    try {
      const purchase = await api.post<PurchaseInvoice>("/api/purchases", {
        requestId,
        supplierId,
        supplierInvoiceNumber: supplierInvoiceNumber.trim(),
        items: lines.map((line) => ({ productId: line.productId, quantity: line.quantity, unitCost: line.unitCost })),
        paid: totals.paid,
        paymentMethod: method,
        updateCostPrice,
        notes: notes.trim(),
      });
      toast.success("تم حفظ فاتورة المشتريات وإضافة الكميات للمخزون.");
      await globalMutate(isFinancialKey);
      setRequestId(newRequestId());
      router.replace(`/purchases/${purchase.id}`);
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="فاتورة مشتريات جديدة"
        description="سجّل كل الأصناف اللي جت من المورد في فاتورة واحدة؛ الكميات ورصيد المورد بيتحدّثوا تلقائيًا."
        icon={<ShoppingCart className="size-5" aria-hidden />}
        actions={
          <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
            رجوع
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="flex flex-col gap-4 lg:col-span-3">
          <Card title="المورد">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput
                label="بحث عن مورد"
                value={supplierQuery}
                onChange={(event) => setSupplierQuery(event.target.value)}
                placeholder="اكتب جزء من اسم المورد..."
              />
              <SelectInput
                label="المورد"
                value={supplierId}
                onChange={(event) => setSupplierId(event.target.value)}
                options={supplierOptions}
                placeholder="اختر المورد"
                error={errors.supplierId}
              />
              <TextInput
                label="رقم فاتورة المورد (اختياري)"
                value={supplierInvoiceNumber}
                onChange={(event) => setSupplierInvoiceNumber(event.target.value)}
              />
            </div>
          </Card>

          <Card padded={false}>
            <div className="flex items-center gap-2 border-b border-ink-200 p-3">
              <SearchInput value={query} onChange={setQuery} placeholder="ابحث باسم المنتج أو الرمز..." className="flex-1" />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label="مسح باركود"
                className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-ink-200 text-ink-600 transition hover:border-brand-300 hover:text-brand-700"
              >
                <ScanLine className="size-5" aria-hidden />
              </button>
            </div>
            {isLoading ? (
              <LoadingState compact />
            ) : (products?.items ?? []).length === 0 ? (
              <EmptyState message="لا توجد منتجات مطابقة." description="أضف المنتج الجديد من شاشة المنتجات أولًا." />
            ) : (
              <ul className="grid gap-2 p-3 sm:grid-cols-2">
                {(products?.items ?? []).map((product) => (
                  <li key={product.id}>
                    <button
                      type="button"
                      onClick={() => addProduct(product)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-ink-200 p-3 text-start transition hover:border-brand-300 hover:bg-brand-50/50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink-800">{product.name}</span>
                        <span className="block truncate text-xs text-ink-500">
                          {product.code} — الرصيد: {formatNumber(product.quantity)} {product.unit}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-bold text-ink-600">
                        تكلفة {formatMoney(product.costPrice ?? 0)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={`أصناف الفاتورة (${formatNumber(lines.length)})`} padded={false}>
            {lines.length === 0 ? (
              <EmptyState message="لم تتم إضافة أي صنف بعد." description="اختر المنتجات من القائمة أعلاه." />
            ) : (
              <ul className="divide-y divide-ink-100">
                {lines.map((line) => (
                  <li key={line.productId} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink-800">{line.name}</p>
                        <p className="text-xs text-ink-500">
                          {line.code} — الرصيد الحالي: {formatNumber(line.currentQuantity)} — بعد الشراء:{" "}
                          {formatNumber(line.currentQuantity + line.quantity)}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="حذف الصنف"
                        onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))}
                      >
                        <Trash2 className="size-4 text-rose-600" aria-hidden />
                      </Button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-3">
                      <TextInput
                        label={`الكمية (${line.unit || "قطعة"})`}
                        value={String(line.quantity)}
                        onChange={(event) =>
                          updateLine(line.productId, { quantity: Math.max(0, Math.round(parseAmount(event.target.value))) })
                        }
                        inputMode="numeric"
                      />
                      <TextInput
                        label="سعر شراء الوحدة"
                        value={String(line.unitCost)}
                        onChange={(event) => updateLine(line.productId, { unitCost: parseAmount(event.target.value) })}
                        inputMode="decimal"
                      />
                      <div className="text-end">
                        <p className="text-xs text-ink-500">إجمالي الصنف</p>
                        <p className="text-base font-extrabold text-brand-700">
                          {formatMoney(line.quantity * line.unitCost)}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card title="الحساب">
            <div className="flex flex-col gap-1 text-sm">
              <Row label="عدد الأصناف" value={formatNumber(lines.length)} />
              <Row label="إجمالي الكمية" value={formatNumber(totals.quantity)} />
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-brand-50 px-3 py-2.5">
              <span className="font-semibold text-brand-900">إجمالي الفاتورة</span>
              <span className="text-lg font-extrabold text-brand-800">{formatMoney(totals.total)}</span>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <TextInput
                label="المدفوع للمورد الآن"
                value={paid}
                onChange={(event) => setPaid(event.target.value)}
                inputMode="decimal"
                error={errors.paid}
              />
              <SelectInput
                label="طريقة الدفع"
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                options={PAYMENT_METHODS.map((item) => ({ value: item, label: item }))}
              />
            </div>

            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="text-ink-600">المتبقي للمورد من الفاتورة</span>
              <span className={totals.remaining > 0 ? "font-bold text-amber-700" : "font-bold text-emerald-700"}>
                {formatMoney(totals.remaining)}
              </span>
            </div>
            {selectedSupplier ? (
              <p className="mt-1 text-xs text-ink-500">
                رصيد المورد بعد الحفظ: {formatMoney(Math.max(0, (selectedSupplier.remaining ?? 0) + totals.remaining))}
              </p>
            ) : null}

            <CheckboxInput
              label="تحديث سعر التكلفة للمنتجات بسعر الشراء ده"
              checked={updateCostPrice}
              onChange={(event) => setUpdateCostPrice(event.target.checked)}
              className="mt-3"
            />

            <TextArea label="ملاحظات" value={notes} onChange={(event) => setNotes(event.target.value)} wrapperClassName="mt-3" />

            <Button size="lg" className="mt-4 w-full" loading={saving} disabled={saving} onClick={() => void submit()}>
              حفظ فاتورة المشتريات
            </Button>
          </Card>

          <Card title="تنبيه">
            <SectionTitle>قواعد الحماية</SectionTitle>
            <ul className="list-inside list-disc space-y-1 text-xs text-ink-600">
              <li>كل الأصناف تُضاف للمخزون مرة واحدة عند الحفظ، بدون حركات مخزن يدوية لكل صنف.</li>
              <li>إعادة الضغط على الحفظ أو إعادة المحاولة لا تكرر الكميات ولا رصيد المورد.</li>
              <li>لتصحيح فاتورة: ألغِها من صفحتها (تُعكس الكميات والرصيد مرة واحدة) ثم سجّل فاتورة جديدة.</li>
            </ul>
          </Card>
        </div>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => void handleScan(code)}
        title="مسح باركود المنتج"
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-ink-600">{label}</span>
      <span className="font-bold text-ink-800">{value}</span>
    </div>
  );
}
