"use client";

import { ArrowRight, Ban, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/ui/field";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, InfoRow, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { isFinancialKey } from "@/lib/swr-invalidate";
import type { PurchaseInvoice } from "@/lib/types";

export function PurchaseDetailView({ purchaseId }: { purchaseId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { hasPermission } = useAuth();
  const allowed = hasPermission("purchases.view");
  const { data: purchase, error, isLoading } = useSWR<PurchaseInvoice>(allowed ? `/api/purchases/${purchaseId}` : null);
  const { mutate: globalMutate } = useSWRConfig();

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  if (!allowed) return <ErrorState message="فواتير المشتريات متاحة للمدير فقط." />;
  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} />;
  if (!purchase) return <ErrorState message="فاتورة المشتريات غير موجودة." />;

  const cancelled = purchase.status === "ملغاة";

  async function cancelPurchase() {
    if (reason.trim().length < 3) {
      toast.error("يرجى كتابة سبب الإلغاء.");
      return;
    }
    setCancelling(true);
    try {
      await api.post(`/api/purchases/${purchaseId}/cancel`, { reason: reason.trim() });
      toast.success("تم إلغاء فاتورة المشتريات وعكس الكميات ورصيد المورد.");
      setCancelOpen(false);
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
        title={purchase.number}
        description={`${purchase.supplierName} — ${formatDateTime(purchase.createdAt)}`}
        icon={<ShoppingCart className="size-5" aria-hidden />}
        actions={
          <>
            <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
              رجوع
            </Button>
            {hasPermission("purchases.cancel") && !cancelled ? (
              <Button variant="danger" icon={<Ban className="size-4" aria-hidden />} onClick={() => setCancelOpen(true)}>
                إلغاء الفاتورة
              </Button>
            ) : null}
          </>
        }
      />

      {cancelled ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          هذه الفاتورة ملغاة{purchase.cancelReason ? ` (${purchase.cancelReason})` : ""} — اتخصمت كمياتها من المخزن واترجع رصيد
          المورد.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="أصناف الفاتورة" className="lg:col-span-2" padded={false}>
          <ul className="divide-y divide-ink-100">
            {purchase.items.map((item) => (
              <li key={item.productId} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <Link href={`/products/${item.productId}`} className="block truncate font-semibold text-ink-800 hover:text-brand-700">
                    {item.name}
                  </Link>
                  <span className="block text-xs text-ink-500">
                    {item.code} — {formatNumber(item.quantity)} {item.unit ?? ""} × {formatMoney(item.unitCost)}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-brand-700">{formatMoney(item.total)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="الحساب">
          <InfoRow label="المورد" value={purchase.supplierName} />
          {purchase.supplierInvoiceNumber ? <InfoRow label="رقم فاتورة المورد" value={purchase.supplierInvoiceNumber} /> : null}
          <InfoRow label="عدد الأصناف" value={formatNumber(purchase.itemsCount ?? purchase.items.length)} />
          <InfoRow label="إجمالي الكمية" value={formatNumber(purchase.totalQuantity ?? 0)} />
          <InfoRow label="الإجمالي" value={<span className="font-bold">{formatMoney(purchase.total)}</span>} />
          <InfoRow label="المدفوع للمورد" value={formatMoney(purchase.paid)} />
          <InfoRow
            label="المتبقي للمورد"
            value={
              purchase.remaining > 0 && !cancelled ? (
                <Badge tone="warning">{formatMoney(purchase.remaining)}</Badge>
              ) : (
                formatMoney(cancelled ? 0 : purchase.remaining)
              )
            }
          />
          {purchase.paymentMethod ? <InfoRow label="طريقة الدفع" value={purchase.paymentMethod} /> : null}
          <InfoRow label="تحديث سعر التكلفة" value={purchase.updateCostPrice ? "نعم" : "لا"} />
          <InfoRow label="سجّلها" value={purchase.createdByName} />
          {purchase.notes ? <InfoRow label="ملاحظات" value={purchase.notes} /> : null}
        </Card>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="إلغاء فاتورة المشتريات"
        description="هتتخصم كميات الأصناف من المخزن ويترجع رصيد المورد مرة واحدة. الفاتورة تفضل في السجل كملغاة."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={cancelling}>
              رجوع
            </Button>
            <Button variant="danger" loading={cancelling} onClick={() => void cancelPurchase()}>
              تأكيد الإلغاء
            </Button>
          </>
        }
      >
        <TextArea label="سبب الإلغاء" value={reason} onChange={(event) => setReason(event.target.value)} />
      </Modal>
    </div>
  );
}
