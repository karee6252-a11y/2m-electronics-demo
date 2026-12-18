"use client";

import { useEffect, useState } from "react";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { CheckboxInput, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { formatMoney, parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import { PAYMENT_METHODS, type PaymentMethod, type Repair } from "@/lib/types";
import { deliveredWhatsAppMessage, openBlankTab, openWhatsApp, prefetchWhatsAppTemplates } from "@/lib/whatsapp";

export function DeliverRepairModal({
  open,
  onClose,
  repair,
  onDelivered,
}: {
  open: boolean;
  onClose: () => void;
  repair: Repair;
  onDelivered: () => void;
}) {
  const toast = useToast();
  const [finalCost, setFinalCost] = useState("");
  const [discount, setDiscount] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("نقدي");
  const [notes, setNotes] = useState("");
  const [print, setPrint] = useState(true);
  const [confirmOverpay, setConfirmOverpay] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setFinalCost(String(repair.finalCost || repair.estimatedCost || 0));
    setDiscount(String(repair.discount || 0));
    setNotes("");
    setConfirmOverpay(false);
    setErrors({});
    const due = Math.max(0, (repair.finalCost || repair.estimatedCost || 0) - (repair.discount || 0) - (repair.paid || 0));
    setAmountPaid(String(due));
  }, [open, repair]);

  const cost = parseAmount(finalCost);
  const disc = parseAmount(discount);
  const paidNow = parseAmount(amountPaid);
  const netTotal = Math.max(0, cost - disc);
  const previouslyPaid = repair.paid ?? 0;
  const due = Math.max(0, netTotal - previouslyPaid);
  const remaining = Math.max(0, netTotal - previouslyPaid - paidNow);
  const overpay = paidNow > due;

  async function submit() {
    setErrors({});
    if (disc > cost) {
      setErrors({ discount: "الخصم أكبر من قيمة الصيانة." });
      return;
    }
    if (overpay && !confirmOverpay) {
      toast.warning("المبلغ المدفوع أكبر من المستحق، يرجى التأكيد للمتابعة.");
      return;
    }
    setSaving(true);
    const whatsappTab = openBlankTab();
    prefetchWhatsAppTemplates();
    try {
      await api.post(`/api/repairs/${repair.id}/deliver`, {
        finalCost: cost,
        discount: disc,
        amountPaid: paidNow,
        paymentMethod: method,
        notes: notes.trim(),
        confirmOverpay,
        print,
      });
      toast.success(SUCCESS_MESSAGES.delivered);
      if (print) toast.info(SUCCESS_MESSAGES.printQueued);
      const opened = openWhatsApp(
        repair.customerPhone,
        await deliveredWhatsAppMessage({
          name: repair.customerName,
          device: repair.device.deviceType,
          number: repair.number,
        }),
        whatsappTab,
      );
      if (!opened) toast.error("لا يوجد رقم واتساب مسجّل لهذا العميل.");
      onDelivered();
      onClose();
    } catch (caught) {
      whatsappTab?.close();
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تسليم الجهاز للعميل"
      description={`${repair.number} — ${repair.customerName}`}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            تأكيد التسليم
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="قيمة الصيانة"
            value={finalCost}
            onChange={(event) => setFinalCost(event.target.value)}
            inputMode="decimal"
            error={errors.finalCost}
            required
          />
          <TextInput
            label="الخصم"
            value={discount}
            onChange={(event) => setDiscount(event.target.value)}
            inputMode="decimal"
            error={errors.discount}
          />
          <TextInput
            label="المبلغ المدفوع الآن"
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

        <div className="rounded-xl bg-ink-50 p-4 text-sm">
          <Row label="الإجمالي بعد الخصم" value={formatMoney(netTotal)} />
          <Row label="المدفوع سابقًا" value={formatMoney(previouslyPaid)} />
          <Row label="المستحق الآن" value={formatMoney(due)} />
          <div className="mt-2 flex items-center justify-between border-t border-ink-200 pt-2 text-base">
            <span className="font-semibold text-ink-700">المتبقي بعد الدفع</span>
            <span className={remaining > 0 ? "font-extrabold text-amber-700" : "font-extrabold text-emerald-700"}>
              {formatMoney(remaining)}
            </span>
          </div>
        </div>

        {overpay ? (
          <CheckboxInput
            label="تأكيد استلام مبلغ أكبر من المستحق"
            description="المبلغ المدخل يتجاوز المبلغ المطلوب من العميل."
            checked={confirmOverpay}
            onChange={(event) => setConfirmOverpay(event.target.checked)}
            className="border-amber-300 bg-amber-50"
          />
        ) : null}

        <TextArea label="ملاحظات التسليم" value={notes} onChange={(event) => setNotes(event.target.value)} />

        <CheckboxInput
          label="طباعة إيصال التسليم"
          checked={print}
          onChange={(event) => setPrint(event.target.checked)}
        />
      </div>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-ink-600">{label}</span>
      <span className="font-bold text-ink-800">{value}</span>
    </div>
  );
}
