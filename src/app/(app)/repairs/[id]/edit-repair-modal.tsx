"use client";

import { useEffect, useState } from "react";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { CheckboxInput, TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SectionTitle } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import type { Repair } from "@/lib/types";

function toDateInput(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

export function EditRepairModal({
  open,
  onClose,
  repair,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  repair: Repair;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [values, setValues] = useState({
    customerName: "",
    customerPhone: "",
    deviceType: "",
    brand: "",
    model: "",
    serial: "",
    imei: "",
    color: "",
    faultDescription: "",
    serviceName: "",
    accessories: "",
    hasCharger: false,
    hasCable: false,
    hasBox: false,
    conditionOnReceive: "",
    customerNotes: "",
    technicianNotes: "",
    estimatedCost: "",
    finalCost: "",
    discount: "",
    deposit: "",
    paid: "",
    expectedDeliveryAt: "",
  });

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setValues({
      customerName: repair.customerName ?? "",
      customerPhone: repair.customerPhone ?? "",
      deviceType: repair.device?.deviceType ?? "",
      brand: repair.device?.brand ?? "",
      model: repair.device?.model ?? "",
      serial: repair.device?.serial ?? "",
      imei: repair.device?.imei ?? "",
      color: repair.device?.color ?? "",
      faultDescription: repair.faultDescription ?? "",
      serviceName: repair.serviceName ?? "",
      accessories: repair.accessories ?? "",
      hasCharger: Boolean(repair.hasCharger),
      hasCable: Boolean(repair.hasCable),
      hasBox: Boolean(repair.hasBox),
      conditionOnReceive: repair.conditionOnReceive ?? "",
      customerNotes: repair.customerNotes ?? "",
      technicianNotes: repair.technicianNotes ?? "",
      estimatedCost: String(repair.estimatedCost ?? 0),
      finalCost: String(repair.finalCost ?? 0),
      discount: String(repair.discount ?? 0),
      deposit: String(repair.deposit ?? 0),
      paid: String(repair.paid ?? 0),
      expectedDeliveryAt: toDateInput(repair.expectedDeliveryAt),
    });
  }, [open, repair]);

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit() {
    setErrors({});
    if (!values.customerName.trim()) {
      setErrors({ customerName: "اسم العميل مطلوب." });
      return;
    }
    if (!values.customerPhone.trim()) {
      setErrors({ customerPhone: "رقم الهاتف مطلوب." });
      return;
    }
    if (!values.faultDescription.trim()) {
      setErrors({ faultDescription: "وصف العطل مطلوب." });
      return;
    }
    const discount = parseAmount(values.discount);
    const finalCost = parseAmount(values.finalCost);
    if (discount > finalCost) {
      setErrors({ discount: "الخصم أكبر من قيمة الصيانة." });
      return;
    }

    setSaving(true);
    try {
      await api.patch(`/api/repairs/${repair.id}`, {
        customerName: values.customerName.trim(),
        customerPhone: values.customerPhone.trim(),
        deviceType: values.deviceType.trim(),
        brand: values.brand.trim(),
        model: values.model.trim(),
        serial: values.serial.trim(),
        imei: values.imei.trim(),
        color: values.color.trim(),
        faultDescription: values.faultDescription.trim(),
        serviceName: values.serviceName.trim(),
        accessories: values.accessories.trim(),
        hasCharger: values.hasCharger,
        hasCable: values.hasCable,
        hasBox: values.hasBox,
        conditionOnReceive: values.conditionOnReceive.trim(),
        customerNotes: values.customerNotes.trim(),
        technicianNotes: values.technicianNotes.trim(),
        estimatedCost: parseAmount(values.estimatedCost),
        finalCost,
        discount,
        deposit: parseAmount(values.deposit),
        paid: parseAmount(values.paid),
        expectedDeliveryAt: values.expectedDeliveryAt,
      });
      toast.success(SUCCESS_MESSAGES.updated);
      onSaved();
      onClose();
    } catch (caught) {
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
      title="تعديل بيانات العملية"
      description={`${repair.number} — يمكن تعديل كل البيانات بما فيها السعر والمبلغ.`}
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            حفظ التعديلات
          </Button>
        </>
      }
    >
      <div className="flex max-h-[70vh] flex-col gap-5 overflow-y-auto pe-1">
        <div>
          <SectionTitle>العميل</SectionTitle>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <TextInput
              label="اسم العميل"
              value={values.customerName}
              onChange={(event) => update("customerName", event.target.value)}
              error={errors.customerName}
              required
            />
            <TextInput
              label="رقم الهاتف"
              value={values.customerPhone}
              onChange={(event) => update("customerPhone", event.target.value)}
              error={errors.customerPhone}
              dir="ltr"
              className="text-start"
              required
            />
          </div>
        </div>

        <div>
          <SectionTitle>الجهاز</SectionTitle>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <TextInput label="نوع الجهاز" value={values.deviceType} onChange={(event) => update("deviceType", event.target.value)} />
            <TextInput label="الشركة المصنعة" value={values.brand} onChange={(event) => update("brand", event.target.value)} />
            <TextInput label="الموديل" value={values.model} onChange={(event) => update("model", event.target.value)} />
            <TextInput label="اللون" value={values.color} onChange={(event) => update("color", event.target.value)} />
            <TextInput
              label="الرقم التسلسلي"
              value={values.serial}
              onChange={(event) => update("serial", event.target.value)}
              dir="ltr"
              className="text-start"
            />
            <TextInput
              label="رقم التعريف"
              value={values.imei}
              onChange={(event) => update("imei", event.target.value)}
              dir="ltr"
              className="text-start"
            />
          </div>
        </div>

        <div>
          <SectionTitle>العطل والخدمة</SectionTitle>
          <div className="mt-2 flex flex-col gap-4">
            <TextArea
              label="وصف العطل الأساسي"
              value={values.faultDescription}
              onChange={(event) => update("faultDescription", event.target.value)}
              error={errors.faultDescription}
              rows={3}
              required
            />
            <TextInput label="الخدمة" value={values.serviceName} onChange={(event) => update("serviceName", event.target.value)} />
            <div>
              <p className="mb-2 text-sm font-medium text-ink-700">الملحقات المستلمة</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <CheckboxInput
                  label="الشاحن"
                  checked={values.hasCharger}
                  onChange={(event) => update("hasCharger", event.target.checked)}
                />
                <CheckboxInput
                  label="الكابل"
                  checked={values.hasCable}
                  onChange={(event) => update("hasCable", event.target.checked)}
                />
                <CheckboxInput
                  label="الكرتونة"
                  checked={values.hasBox}
                  onChange={(event) => update("hasBox", event.target.checked)}
                />
              </div>
            </div>
            <TextInput label="ملحقات أخرى" value={values.accessories} onChange={(event) => update("accessories", event.target.value)} />
            <TextArea
              label="حالة الجهاز عند الاستلام"
              value={values.conditionOnReceive}
              onChange={(event) => update("conditionOnReceive", event.target.value)}
              rows={2}
            />
            <TextArea
              label="ملاحظات العميل"
              value={values.customerNotes}
              onChange={(event) => update("customerNotes", event.target.value)}
              rows={2}
            />
            <TextArea
              label="ملاحظات الفني"
              value={values.technicianNotes}
              onChange={(event) => update("technicianNotes", event.target.value)}
              rows={2}
            />
            <TextInput
              label="موعد التسليم المتوقع"
              type="date"
              value={values.expectedDeliveryAt}
              onChange={(event) => update("expectedDeliveryAt", event.target.value)}
            />
          </div>
        </div>

        <div>
          <SectionTitle>الحساب</SectionTitle>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <TextInput
              label="التكلفة التقديرية"
              value={values.estimatedCost}
              onChange={(event) => update("estimatedCost", event.target.value)}
              inputMode="decimal"
              error={errors.estimatedCost}
            />
            <TextInput
              label="قيمة الصيانة"
              value={values.finalCost}
              onChange={(event) => update("finalCost", event.target.value)}
              inputMode="decimal"
              error={errors.finalCost}
            />
            <TextInput
              label="الخصم"
              value={values.discount}
              onChange={(event) => update("discount", event.target.value)}
              inputMode="decimal"
              error={errors.discount}
            />
            <TextInput
              label="العربون"
              value={values.deposit}
              onChange={(event) => {
                const nextDeposit = event.target.value;
                // العربون جزء من المدفوع: لو المدفوع ماشي مع العربون نحرّكه بنفس الفرق.
                setValues((current) => {
                  const originalPaid = repair.paid ?? 0;
                  const originalDeposit = repair.deposit ?? 0;
                  const tracking =
                    parseAmount(current.paid) === originalPaid + (parseAmount(current.deposit) - originalDeposit);
                  return {
                    ...current,
                    deposit: nextDeposit,
                    paid: tracking
                      ? String(Math.max(0, originalPaid + (parseAmount(nextDeposit) - originalDeposit)))
                      : current.paid,
                  };
                });
              }}
              inputMode="decimal"
              error={errors.deposit}
            />
            <TextInput
              label="إجمالي المدفوع"
              value={values.paid}
              onChange={(event) => update("paid", event.target.value)}
              inputMode="decimal"
              error={errors.paid}
              hint="يشمل العربون"
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
