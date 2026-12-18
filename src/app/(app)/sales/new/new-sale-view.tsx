"use client";

import { ArrowRight, Minus, Plus, Receipt, ScanLine, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";

import { CustomerPicker } from "@/components/pickers/customer-picker";
import { useToast } from "@/components/providers/toast-provider";
import { BarcodeScannerModal } from "@/components/scanner/barcode-scanner";
import { Button } from "@/components/ui/button";
import { CheckboxInput, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { EmptyState, LoadingState } from "@/components/ui/feedback";
import { Card, PageHeader, SearchInput, SectionTitle, useDebounced } from "@/components/ui/misc";
import { ApiError, api, buildQuery, errorMessage } from "@/lib/api-client";
import { formatMoney, formatNumber, parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import { PAYMENT_METHODS, type Customer, type Invoice, type Paginated, type PaymentMethod, type Product } from "@/lib/types";

interface CartLine {
  id: string;
  productId?: string;
  type?: "service";
  code: string;
  name: string;
  unit: string;
  available: number;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export function NewSaleView() {
  const router = useRouter();
  const toast = useToast();

  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [walkInName, setWalkInName] = useState("عميل نقدي");
  const [useWalkIn, setUseWalkIn] = useState(true);
  const [invoiceDiscount, setInvoiceDiscount] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("نقدي");
  const [notes, setNotes] = useState("");
  const [print, setPrint] = useState(true);
  const [confirmOverpay, setConfirmOverpay] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: products, isLoading } = useSWR<Paginated<Product>>(
    `/api/products${buildQuery({ q: debounced.trim().length >= 2 ? debounced.trim() : undefined, limit: 12 })}`,
  );

  const addProduct = useCallback(
    (product: Product) => {
      if (product.quantity <= 0) {
        toast.error(`المنتج "${product.name}" غير متوفر في المخزون حاليًا.`);
        return;
      }
      setLines((current) => {
        const existing = current.find((line) => line.productId === product.id);
        if (existing) {
          if (existing.quantity + 1 > product.quantity) {
            toast.error(`لا يمكن بيع كمية أكبر من المتاح. المتاح: ${product.quantity}.`);
            return current;
          }
          return current.map((line) =>
            line.productId === product.id ? { ...line, quantity: line.quantity + 1 } : line,
          );
        }
        return [
          ...current,
          {
            id: product.id,
            productId: product.id,
            code: product.code,
            name: product.name,
            unit: product.unit,
            available: product.quantity,
            quantity: 1,
            unitPrice: product.salePrice,
            discount: 0,
          },
        ];
      });
    },
    [toast],
  );

  function addGeneralMaintenance() {
    setLines((current) => [
      ...current,
      {
        id: `service-${globalThis.crypto.randomUUID()}`,
        type: "service",
        code: "خدمة",
        name: "صيانة عامة",
        unit: "خدمة",
        available: 1,
        quantity: 1,
        unitPrice: 0,
        discount: 0,
      },
    ]);
  }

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

  function updateLine(id: string, patch: Partial<CartLine>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  function removeLine(id: string) {
    setLines((current) => current.filter((line) => line.id !== id));
  }

  const totals = useMemo(() => {
    const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
    const lineDiscounts = lines.reduce((sum, line) => sum + line.discount, 0);
    const extraDiscount = parseAmount(invoiceDiscount);
    const total = Math.max(0, subtotal - lineDiscounts - extraDiscount);
    const paid = parseAmount(amountPaid);
    return { subtotal, lineDiscounts, extraDiscount, total, paid, remaining: Math.max(0, total - paid) };
  }, [amountPaid, invoiceDiscount, lines]);

  const overpay = totals.paid > totals.total;

  async function submit() {
    setErrors({});
    if (lines.length === 0) {
      toast.error("يجب إضافة منتج واحد على الأقل إلى الفاتورة.");
      return;
    }
    if (!useWalkIn && !customer) {
      toast.error("يرجى اختيار العميل أو التحويل إلى عميل نقدي.");
      return;
    }
    if (overpay && !confirmOverpay) {
      toast.warning("المبلغ المدفوع أكبر من إجمالي الفاتورة، يرجى التأكيد للمتابعة.");
      return;
    }

    setSaving(true);
    try {
      const invoice = await api.post<Invoice>("/api/invoices", {
        customerId: useWalkIn ? undefined : customer?.id,
        customerName: useWalkIn ? walkInName.trim() || "عميل نقدي" : customer?.name,
        customerPhone: useWalkIn ? undefined : customer?.phone,
        items: lines.map((line) =>
          line.type === "service"
            ? { type: "service" as const, name: line.name, quantity: 1, unitPrice: line.unitPrice, discount: line.discount }
            : { type: "product" as const, productId: line.productId, quantity: line.quantity, unitPrice: line.unitPrice, discount: line.discount },
        ),
        discount: totals.extraDiscount,
        amountPaid: totals.paid,
        paymentMethod: method,
        notes: notes.trim(),
        confirmOverpay,
        print,
      });
      toast.success(SUCCESS_MESSAGES.invoiceCreated);
      if (print) toast.info(SUCCESS_MESSAGES.printQueued);
      router.replace(`/sales/${invoice.id}`);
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
        title="فاتورة بيع جديدة"
        description="ابحث عن المنتج أو امسح الباركود لإضافته إلى الفاتورة."
        icon={<Receipt className="size-5" aria-hidden />}
        actions={
          <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
            رجوع
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-5">
        {/* اختيار المنتجات */}
        <div className="flex flex-col gap-4 lg:col-span-3">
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
            <div className="border-b border-ink-100 px-3 py-2">
              <Button variant="outline" size="sm" onClick={addGeneralMaintenance}>
                إضافة صيانة عامة للفاتورة
              </Button>
            </div>

            {isLoading ? (
              <LoadingState compact />
            ) : (products?.items ?? []).length === 0 ? (
              <EmptyState message="لا توجد منتجات مطابقة." />
            ) : (
              <ul className="grid gap-2 p-3 sm:grid-cols-2">
                {(products?.items ?? []).map((product) => (
                  <li key={product.id}>
                    <button
                      type="button"
                      onClick={() => addProduct(product)}
                      disabled={product.quantity <= 0}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-ink-200 p-3 text-start transition hover:border-brand-300 hover:bg-brand-50/50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink-800">{product.name}</span>
                        <span className="block truncate text-xs text-ink-500">
                          {product.code} — المتاح: {formatNumber(product.quantity)} {product.unit}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-bold text-brand-700">{formatMoney(product.salePrice)}</span>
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
                  <li key={line.id} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink-800">{line.name}</p>
                        <p className="text-xs text-ink-500">
                          {line.type === "service" ? "خدمة لا تخصم من المخزون" : `${line.code} — المتاح: ${formatNumber(line.available)}`}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="حذف الصنف"
                        onClick={() => removeLine(line.id)}
                      >
                        <Trash2 className="size-4 text-rose-600" aria-hidden />
                      </Button>
                    </div>

                    <div className="mt-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
                      {line.type === "service" ? (
                        <div className="flex h-10 items-center text-sm font-semibold text-ink-600">الكمية: خدمة واحدة</div>
                      ) : (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="إنقاص الكمية"
                          onClick={() => updateLine(line.id, { quantity: Math.max(1, line.quantity - 1) })}
                        >
                          <Minus className="size-4" aria-hidden />
                        </Button>
                        <input
                          value={line.quantity}
                          onChange={(event) => {
                            const value = Math.max(1, Math.round(parseAmount(event.target.value)));
                            if (value > line.available) {
                              toast.error(`الكمية المتاحة من "${line.name}" هي ${line.available} فقط.`);
                              updateLine(line.id, { quantity: line.available });
                              return;
                            }
                            updateLine(line.id, { quantity: value });
                          }}
                          inputMode="numeric"
                          aria-label="الكمية"
                          className="field-base h-10 w-16 text-center"
                        />
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="زيادة الكمية"
                          onClick={() => {
                            if (line.quantity + 1 > line.available) {
                              toast.error(`الكمية المتاحة من "${line.name}" هي ${line.available} فقط.`);
                              return;
                            }
                            updateLine(line.id, { quantity: line.quantity + 1 });
                          }}
                        >
                          <Plus className="size-4" aria-hidden />
                        </Button>
                      </div>
                      )}

                      <TextInput
                        label={line.type === "service" ? "سعر الصيانة" : "سعر البيع"}
                        value={String(line.unitPrice)}
                        onChange={(event) => updateLine(line.id, { unitPrice: parseAmount(event.target.value) })}
                        inputMode="decimal"
                        hint={line.type === "service" ? "أدخل قيمة الخدمة يدويًا" : undefined}
                      />
                      <TextInput
                        label="خصم الصنف"
                        value={String(line.discount)}
                        onChange={(event) => updateLine(line.id, { discount: parseAmount(event.target.value) })}
                        inputMode="decimal"
                      />
                      <div className="text-end">
                        <p className="text-xs text-ink-500">إجمالي الصنف</p>
                        <p className="text-base font-extrabold text-brand-700">
                          {formatMoney(Math.max(0, line.quantity * line.unitPrice - line.discount))}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* الملخص والدفع */}
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card title="العميل">
            <CheckboxInput
              label="عميل نقدي (بدون تسجيل)"
              checked={useWalkIn}
              onChange={(event) => {
                setUseWalkIn(event.target.checked);
                if (event.target.checked) setCustomer(null);
              }}
            />
            {useWalkIn ? (
              <TextInput
                label="اسم العميل على الفاتورة"
                value={walkInName}
                onChange={(event) => setWalkInName(event.target.value)}
                wrapperClassName="mt-3"
              />
            ) : (
              <div className="mt-3">
                <CustomerPicker
                  selected={customer}
                  onSelect={setCustomer}
                  onClear={() => setCustomer(null)}
                  allowNew={false}
                />
              </div>
            )}
          </Card>

          <Card title="الحساب">
            <div className="flex flex-col gap-1 text-sm">
              <Row label="الإجمالي قبل الخصم" value={formatMoney(totals.subtotal)} />
              <Row label="خصم الأصناف" value={formatMoney(totals.lineDiscounts)} />
            </div>

            <TextInput
              label="خصم إضافي على الفاتورة"
              value={invoiceDiscount}
              onChange={(event) => setInvoiceDiscount(event.target.value)}
              inputMode="decimal"
              error={errors.discount}
              wrapperClassName="mt-3"
            />

            <div className="mt-3 flex items-center justify-between rounded-xl bg-brand-50 px-3 py-2.5">
              <span className="font-semibold text-brand-900">الإجمالي المستحق</span>
              <span className="text-lg font-extrabold text-brand-800">{formatMoney(totals.total)}</span>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <TextInput
                label="المبلغ المدفوع"
                value={amountPaid}
                onChange={(event) => setAmountPaid(event.target.value)}
                inputMode="decimal"
                error={errors.amountPaid}
              />
              <SelectInput
                label="طريقة الدفع"
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                options={PAYMENT_METHODS.map((item) => ({ value: item, label: item }))}
              />
            </div>

            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="text-ink-600">المتبقي</span>
              <span className={totals.remaining > 0 ? "font-bold text-amber-700" : "font-bold text-emerald-700"}>
                {formatMoney(totals.remaining)}
              </span>
            </div>

            {overpay ? (
              <CheckboxInput
                label="تأكيد استلام مبلغ أكبر من الإجمالي"
                checked={confirmOverpay}
                onChange={(event) => setConfirmOverpay(event.target.checked)}
                className="mt-3 border-amber-300 bg-amber-50"
              />
            ) : null}

            <TextArea
              label="ملاحظات"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              wrapperClassName="mt-3"
            />

            <CheckboxInput
              label="طباعة الفاتورة بعد الحفظ"
              checked={print}
              onChange={(event) => setPrint(event.target.checked)}
              className="mt-3"
            />

            <Button size="lg" className="mt-4 w-full" loading={saving} onClick={() => void submit()}>
              حفظ الفاتورة
            </Button>
          </Card>

          <Card title="تنبيه">
            <SectionTitle>قواعد الحماية</SectionTitle>
            <ul className="list-inside list-disc space-y-1 text-xs text-ink-600">
              <li>لا يمكن بيع كمية أكبر من الكمية المتاحة في المخزن.</li>
              <li>يتم خصم الكميات من المخزن تلقائيًا عند حفظ الفاتورة.</li>
              <li>رقم الفاتورة يُنشأ تلقائيًا ولا يمكن تكراره.</li>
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
