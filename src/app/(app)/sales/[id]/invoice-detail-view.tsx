"use client";

import { ArrowRight, Ban, CreditCard, Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { PurgeDialog } from "@/components/admin/purge-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { CheckboxInput, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, InfoRow, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, formatNumber, parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import { isFinancialKey } from "@/lib/swr-invalidate";
import { PAYMENT_METHODS, type Invoice, type Payment, type PaymentMethod } from "@/lib/types";

export function InvoiceDetailView({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { hasPermission, user } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<{ invoice: Invoice; payments: Payment[] }>(
    `/api/invoices/${invoiceId}`,
  );
  const { mutate: globalMutate } = useSWRConfig();

  const [printing, setPrinting] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("نقدي");
  const [payNotes, setPayNotes] = useState("");
  const [confirmOverpay, setConfirmOverpay] = useState(false);
  const [paying, setPaying] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data) return <ErrorState message="الفاتورة غير موجودة." />;

  const { invoice } = data;
  const isAdmin = user?.role === "admin";
  const cancelled = invoice.status === "ملغاة";

  async function print() {
    setPrinting(true);
    try {
      await api.post("/api/print", { document: "فاتورة", refId: invoiceId, copies: 1 });
      toast.success(SUCCESS_MESSAGES.printQueued);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setPrinting(false);
    }
  }

  async function submitPayment() {
    const amount = parseAmount(payAmount);
    if (amount <= 0) {
      toast.error("يرجى إدخال مبلغ أكبر من صفر.");
      return;
    }
    setPaying(true);
    try {
      await api.post("/api/payments", {
        refType: "فاتورة",
        refId: invoiceId,
        amount,
        method: payMethod,
        notes: payNotes.trim(),
        confirmOverpay,
      });
      toast.success(SUCCESS_MESSAGES.paymentRecorded);
      setPayOpen(false);
      setPayAmount("");
      setPayNotes("");
      setConfirmOverpay(false);
      void globalMutate(isFinancialKey);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setPaying(false);
    }
  }

  async function cancelInvoice() {
    if (cancelReason.trim().length < 3) {
      toast.error("يرجى كتابة سبب الإلغاء.");
      return;
    }
    setCancelling(true);
    try {
      await api.post(`/api/invoices/${invoiceId}/cancel`, { reason: cancelReason.trim() });
      toast.success("تم إلغاء الفاتورة وإرجاع الكميات إلى المخزن.");
      setCancelOpen(false);
      // لوحة التحكم ("مبيعات اليوم") والأرصدة تتحدّث فورًا بعد الإلغاء.
      void globalMutate(isFinancialKey);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={invoice.number}
        description={`${invoice.customerName} — ${formatDateTime(invoice.createdAt)}`}
        actions={
          <>
            <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
              رجوع
            </Button>
            {hasPermission("printing.print") ? (
              <Button
                variant="secondary"
                loading={printing}
                icon={<Printer className="size-4" aria-hidden />}
                onClick={() => void print()}
              >
                طباعة الفاتورة
              </Button>
            ) : null}
            {hasPermission("payments.create") && invoice.remaining > 0 && !cancelled ? (
              <Button icon={<CreditCard className="size-4" aria-hidden />} onClick={() => setPayOpen(true)}>
                تسجيل دفعة
              </Button>
            ) : null}
            {hasPermission("invoices.cancel") && !cancelled ? (
              <Button variant="danger" icon={<Ban className="size-4" aria-hidden />} onClick={() => setCancelOpen(true)}>
                إلغاء الفاتورة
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

      {cancelled ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          هذه الفاتورة ملغاة وتمت إعادة كمياتها إلى المخزن.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="أصناف الفاتورة" className="lg:col-span-2" padded={false}>
          <ul className="divide-y divide-ink-100 lg:hidden">
            {invoice.items.map((item, index) => (
              <li key={item.productId ?? `service-${index}`} className="px-4 py-3">
                <p className="font-semibold text-ink-800">{item.name}</p>
                <p className="text-xs text-ink-500">{item.code}</p>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-ink-600">
                  <span>الكمية: {formatNumber(item.quantity)}</span>
                  <span>سعر الوحدة: {formatMoney(item.unitPrice)}</span>
                  <span>الخصم: {formatMoney(item.discount)}</span>
                  {isAdmin ? <span>التكلفة: {formatMoney(item.unitCost ?? 0)}</span> : null}
                </div>
                <p className="mt-2 text-sm font-bold text-brand-700">{formatMoney(item.total)}</p>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50 text-ink-600">
                  <th className="px-4 py-2.5 text-start font-semibold">الصنف</th>
                  <th className="px-4 py-2.5 text-center font-semibold">الكمية</th>
                  <th className="px-4 py-2.5 text-center font-semibold">سعر الوحدة</th>
                  <th className="px-4 py-2.5 text-center font-semibold">الخصم</th>
                  {isAdmin ? <th className="px-4 py-2.5 text-center font-semibold">التكلفة</th> : null}
                  <th className="px-4 py-2.5 text-center font-semibold">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item, index) => (
                  <tr key={item.productId ?? `service-${index}`} className="border-b border-ink-100 last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-ink-800">{item.name}</p>
                      <p className="text-xs text-ink-500">{item.code}</p>
                    </td>
                    <td className="px-4 py-2.5 text-center">{formatNumber(item.quantity)}</td>
                    <td className="px-4 py-2.5 text-center">{formatMoney(item.unitPrice)}</td>
                    <td className="px-4 py-2.5 text-center">{formatMoney(item.discount)}</td>
                    {isAdmin ? (
                      <td className="px-4 py-2.5 text-center text-ink-500">{formatMoney(item.unitCost ?? 0)}</td>
                    ) : null}
                    <td className="px-4 py-2.5 text-center font-bold text-brand-700">{formatMoney(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="ملخص الفاتورة">
            <InfoRow label="رقم الفاتورة" value={invoice.number} />
            <InfoRow
              label="العميل"
              value={
                invoice.customerId ? (
                  <Link href={`/customers/${invoice.customerId}`} className="font-semibold text-brand-700">
                    {invoice.customerName}
                  </Link>
                ) : (
                  invoice.customerName
                )
              }
            />
            <InfoRow label="الموظف" value={invoice.createdByName} />
            <InfoRow label="التاريخ والوقت" value={formatDateTime(invoice.createdAt)} />
            <InfoRow label="الإجمالي قبل الخصم" value={formatMoney(invoice.subtotal)} />
            <InfoRow label="الخصم" value={formatMoney(invoice.discount)} />
            <InfoRow label="الإجمالي" value={<span className="font-bold">{formatMoney(invoice.total)}</span>} />
            <InfoRow label="المدفوع" value={formatMoney(invoice.paid)} />
            <InfoRow
              label="المتبقي"
              value={
                invoice.remaining > 0 ? (
                  <Badge tone="warning">{formatMoney(invoice.remaining)}</Badge>
                ) : (
                  <Badge tone="success">مسدّدة</Badge>
                )
              }
            />
            <InfoRow label="طريقة الدفع" value={invoice.paymentMethod} />
            {isAdmin ? <InfoRow label="إجمالي التكلفة" value={formatMoney(invoice.totalCost ?? 0)} /> : null}
            {isAdmin ? (
              <InfoRow
                label="الربح"
                value={<span className="font-bold text-emerald-700">{formatMoney(invoice.profit ?? 0)}</span>}
              />
            ) : null}
            <InfoRow label="ملاحظات" value={invoice.notes} />
          </Card>

          <Card title="المدفوعات" padded={false}>
            {data.payments.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-500">لا توجد مدفوعات مسجّلة.</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {data.payments.map((payment) => (
                  <li key={payment.id} className="px-4 py-2.5">
                    <p className={payment.voided ? "text-sm font-semibold text-ink-400 line-through" : "text-sm font-semibold text-ink-800"}>
                      {formatMoney(payment.amount)}{" "}
                      {payment.voided ? <Badge tone="danger">ملغاة</Badge> : null}
                    </p>
                    <p className="text-xs text-ink-500">
                      {payment.method} — {payment.byName} — {formatDateTime(payment.at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="تسجيل دفعة"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)} disabled={paying}>
              إلغاء
            </Button>
            <Button onClick={() => void submitPayment()} loading={paying}>
              حفظ الدفعة
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-700">
            المبلغ المتبقي على الفاتورة: <span className="font-bold">{formatMoney(invoice.remaining)}</span>
          </p>
          <TextInput
            label="المبلغ"
            value={payAmount}
            onChange={(event) => setPayAmount(event.target.value)}
            inputMode="decimal"
            required
            autoFocus
          />
          <SelectInput
            label="طريقة الدفع"
            value={payMethod}
            onChange={(event) => setPayMethod(event.target.value as PaymentMethod)}
            options={PAYMENT_METHODS.map((item) => ({ value: item, label: item }))}
          />
          <TextArea label="ملاحظات" value={payNotes} onChange={(event) => setPayNotes(event.target.value)} />
          {parseAmount(payAmount) > invoice.remaining ? (
            <CheckboxInput
              label="تأكيد استلام مبلغ أكبر من المستحق"
              checked={confirmOverpay}
              onChange={(event) => setConfirmOverpay(event.target.checked)}
              className="border-amber-300 bg-amber-50"
            />
          ) : null}
        </div>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="إلغاء الفاتورة"
        description="سيتم إرجاع كميات الأصناف إلى المخزن. لا يتم حذف الفاتورة نهائيًا."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={cancelling}>
              تراجع
            </Button>
            <Button variant="danger" onClick={() => void cancelInvoice()} loading={cancelling}>
              تأكيد الإلغاء
            </Button>
          </>
        }
      >
        <TextArea
          label="سبب الإلغاء"
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
          required
          autoFocus
        />
      </Modal>

      <PurgeDialog
        open={deleteOpen}
        kind="invoice"
        id={invoiceId}
        fallbackLabel={invoice.number}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.push("/sales")}
      />
    </div>
  );
}
