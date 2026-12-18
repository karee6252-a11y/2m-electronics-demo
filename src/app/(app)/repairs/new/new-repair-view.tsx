"use client";

import clsx from "clsx";
import { ArrowRight, Check, Printer, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import useSWR from "swr";

import { CustomerPicker } from "@/components/pickers/customer-picker";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { CheckboxInput, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Card, PageHeader, SectionTitle } from "@/components/ui/misc";
import { ApiError, api, buildQuery, errorMessage } from "@/lib/api-client";
import { formatMoney, parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import { PAYMENT_METHODS, type Customer, type Device, type Paginated, type Repair } from "@/lib/types";
import { openBlankTab, openWhatsApp, prefetchWhatsAppTemplates, receivedWhatsAppMessage } from "@/lib/whatsapp";

const STEPS = ["بيانات العميل", "بيانات الجهاز", "العطل", "حالة الجهاز", "الدفع", "الطباعة"] as const;

const CONDITIONS = ["ممتازة", "جيدة", "متوسطة", "ضعيفة", "تالفة"] as const;

const DEVICE_TYPES = [
  "شاشة تلفزيون",
  "شاشة كمبيوتر",
  "لابتوب",
  "هاتف محمول",
  "جهاز لوحي",
  "ريسيفر",
  "كمبيوتر مكتبي",
  "جهاز آخر",
];

interface FormState {
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerPhone2: string;
  customerAddress: string;
  deviceId: string;
  deviceType: string;
  category: string;
  brand: string;
  model: string;
  serial: string;
  imei: string;
  color: string;
  bodyCondition: string;
  screenCondition: string;
  batteryCondition: string;
  hasCharger: boolean;
  hasCable: boolean;
  hasBox: boolean;
  accessories: string;
  faultDescription: string;
  serviceName: string;
  conditionOnReceive: string;
  customerNotes: string;
  estimatedCost: string;
  deposit: string;
  depositMethod: (typeof PAYMENT_METHODS)[number];
  expectedDeliveryAt: string;
  print: boolean;
}

const INITIAL: FormState = {
  customerId: "",
  customerName: "",
  customerPhone: "",
  customerPhone2: "",
  customerAddress: "",
  deviceId: "",
  deviceType: "",
  category: "",
  brand: "",
  model: "",
  serial: "",
  imei: "",
  color: "",
  bodyCondition: "",
  screenCondition: "",
  batteryCondition: "",
  hasCharger: false,
  hasCable: false,
  hasBox: false,
  accessories: "",
  faultDescription: "",
  serviceName: "",
  conditionOnReceive: "",
  customerNotes: "",
  estimatedCost: "",
  deposit: "",
  depositMethod: "نقدي",
  expectedDeliveryAt: "",
  print: true,
};

export function NewRepairView() {
  const router = useRouter();
  const toast = useToast();

  const [step, setStep] = useState(0);
  const [values, setValues] = useState<FormState>(INITIAL);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [manualCustomer, setManualCustomer] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const { data: customerDevices } = useSWR<Paginated<Device>>(
    selectedCustomer ? `/api/devices${buildQuery({ customerId: selectedCustomer.id, limit: 20 })}` : null,
  );

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const estimatedCost = parseAmount(values.estimatedCost);
  const deposit = parseAmount(values.deposit);
  const remaining = Math.max(0, estimatedCost - deposit);

  const stepValid = useMemo(() => {
    if (step === 0) return Boolean(values.customerId || (values.customerName.trim() && values.customerPhone.trim()));
    if (step === 1) return Boolean(values.deviceId || values.deviceType.trim());
    if (step === 2) return values.faultDescription.trim().length > 0;
    if (step === 4) return deposit <= estimatedCost || estimatedCost === 0;
    return true;
  }, [deposit, estimatedCost, step, values]);

  function goNext() {
    if (!stepValid) {
      const messages: Record<number, string> = {
        0: "يرجى اختيار عميل مسجّل أو إدخال اسم العميل ورقم هاتفه.",
        1: "يرجى اختيار جهاز مسجّل أو إدخال نوع الجهاز.",
        2: "يرجى كتابة وصف العطل.",
        4: "العربون أكبر من التكلفة التقديرية.",
      };
      toast.error(messages[step] ?? "يرجى استكمال البيانات المطلوبة.");
      return;
    }
    setStep((current) => Math.min(STEPS.length - 1, current + 1));
  }

  async function submit() {
    setErrors({});
    setSaving(true);
    const whatsappTab = openBlankTab();
    prefetchWhatsAppTemplates();
    try {
      const payload = {
        customer: values.customerId
          ? {
              id: values.customerId,
              name: values.customerName.trim(),
              phone: values.customerPhone.trim(),
              phone2: values.customerPhone2.trim(),
              address: values.customerAddress.trim(),
            }
          : {
              name: values.customerName.trim(),
              phone: values.customerPhone.trim(),
              phone2: values.customerPhone2.trim(),
              address: values.customerAddress.trim(),
            },
        device: values.deviceId
          ? {
              id: values.deviceId,
              // الملحقات تتبع عملية الاستلام الحالية حتى لو الجهاز مسجّل من قبل.
              hasCharger: values.hasCharger,
              hasCable: values.hasCable,
              hasBox: values.hasBox,
              accessories: values.accessories.trim(),
            }
          : {
              deviceType: values.deviceType.trim(),
              category: values.category.trim(),
              brand: values.brand.trim(),
              model: values.model.trim(),
              serial: values.serial.trim(),
              imei: values.imei.trim(),
              color: values.color.trim(),
              bodyCondition: values.bodyCondition || undefined,
              screenCondition: values.screenCondition || undefined,
              batteryCondition: values.batteryCondition || undefined,
              hasCharger: values.hasCharger,
              hasCable: values.hasCable,
              hasBox: values.hasBox,
              accessories: values.accessories.trim(),
            },
        faultDescription: values.faultDescription.trim(),
        serviceName: values.serviceName.trim(),
        conditionOnReceive: values.conditionOnReceive.trim(),
        customerNotes: values.customerNotes.trim(),
        estimatedCost,
        deposit,
        depositMethod: deposit > 0 ? values.depositMethod : undefined,
        expectedDeliveryAt: values.expectedDeliveryAt || undefined,
        print: values.print,
      };

      const repair = await api.post<Repair>("/api/repairs", payload);
      toast.success(SUCCESS_MESSAGES.repairCreated);
      if (values.print) toast.info(SUCCESS_MESSAGES.printQueued);
      const phone = repair.customerPhone || values.customerPhone || selectedCustomer?.phone || "";
      const opened = openWhatsApp(
        phone,
        await receivedWhatsAppMessage({
          name: repair.customerName || values.customerName || selectedCustomer?.name || "",
          device: repair.device?.deviceType || values.deviceType,
          number: repair.number,
        }),
        whatsappTab,
      );
      if (!opened) toast.error("لا يوجد رقم واتساب مسجّل لهذا العميل.");
      router.replace(`/repairs/${repair.id}`);
    } catch (caught) {
      whatsappTab?.close();
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="استلام جهاز للصيانة"
        description="أدخل البيانات خطوة بخطوة، ويمكنك التنقل بينها في أي وقت."
        icon={<Wrench className="size-5" aria-hidden />}
        actions={
          <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
            رجوع
          </Button>
        }
      />

      {/* شريط الخطوات */}
      <ol className="flex gap-1 overflow-x-auto rounded-xl bg-white p-2 no-print">
        {STEPS.map((label, index) => (
          <li key={label} className="flex-1">
            <button
              type="button"
              onClick={() => setStep(index)}
              className={clsx(
                "flex w-full min-w-max items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold transition",
                index === step
                  ? "bg-brand-700 text-white"
                  : index < step
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-500 hover:bg-ink-100",
              )}
            >
              {index < step ? <Check className="size-3.5" aria-hidden /> : <span>{index + 1}</span>}
              {label}
            </button>
          </li>
        ))}
      </ol>

      <Card>
        {step === 0 ? (
          <div className="flex flex-col gap-4">
            <SectionTitle>اختر عميلًا مسجّلًا أو أدخل بيانات عميل جديد</SectionTitle>
            {!manualCustomer ? (
              <>
                <CustomerPicker
                  selected={selectedCustomer}
                  onSelect={(customer) => {
                    setSelectedCustomer(customer);
                    update("customerId", customer.id);
                    update("customerName", customer.name);
                    update("customerPhone", customer.phone);
                    update("customerPhone2", customer.phone2 ?? "");
                    update("customerAddress", customer.address ?? "");
                  }}
                  onClear={() => {
                    setSelectedCustomer(null);
                    update("customerId", "");
                    update("customerName", "");
                    update("customerPhone", "");
                    update("customerPhone2", "");
                    update("customerAddress", "");
                    update("deviceId", "");
                  }}
                  onCreateNew={() => {
                    setManualCustomer(true);
                    setSelectedCustomer(null);
                    update("customerId", "");
                  }}
                />
                {selectedCustomer ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput
                      label="اسم العميل"
                      value={values.customerName}
                      onChange={(event) => update("customerName", event.target.value)}
                      required
                    />
                    <TextInput
                      label="رقم الهاتف"
                      value={values.customerPhone}
                      onChange={(event) => update("customerPhone", event.target.value)}
                      inputMode="tel"
                      dir="ltr"
                      className="text-start"
                      required
                    />
                    <TextInput
                      label="رقم هاتف إضافي"
                      value={values.customerPhone2}
                      onChange={(event) => update("customerPhone2", event.target.value)}
                      inputMode="tel"
                      dir="ltr"
                      className="text-start"
                    />
                    <TextInput
                      label="العنوان"
                      value={values.customerAddress}
                      onChange={(event) => update("customerAddress", event.target.value)}
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput
                  label="اسم العميل"
                  value={values.customerName}
                  onChange={(event) => update("customerName", event.target.value)}
                  required
                  autoFocus
                />
                <TextInput
                  label="رقم الهاتف"
                  value={values.customerPhone}
                  onChange={(event) => update("customerPhone", event.target.value)}
                  inputMode="tel"
                  dir="ltr"
                  className="text-start"
                  required
                />
                <TextInput
                  label="رقم هاتف إضافي"
                  value={values.customerPhone2}
                  onChange={(event) => update("customerPhone2", event.target.value)}
                  inputMode="tel"
                  dir="ltr"
                  className="text-start"
                />
                <TextInput
                  label="العنوان"
                  value={values.customerAddress}
                  onChange={(event) => update("customerAddress", event.target.value)}
                />
                <Button
                  variant="ghost"
                  className="sm:col-span-2"
                  onClick={() => {
                    setManualCustomer(false);
                    update("customerName", "");
                    update("customerPhone", "");
                  }}
                >
                  البحث عن عميل مسجّل بدلًا من ذلك
                </Button>
              </div>
            )}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-4">
            {selectedCustomer && (customerDevices?.items ?? []).length > 0 ? (
              <div>
                <SectionTitle>أجهزة العميل المسجّلة</SectionTitle>
                <div className="flex flex-wrap gap-2">
                  {(customerDevices?.items ?? []).map((device) => (
                    <button
                      key={device.id}
                      type="button"
                      onClick={() => {
                        if (values.deviceId === device.id) {
                          update("deviceId", "");
                          return;
                        }
                        setValues((current) => ({
                          ...current,
                          deviceId: device.id,
                          hasCharger: Boolean(device.hasCharger),
                          hasCable: Boolean(device.hasCable),
                          hasBox: Boolean(device.hasBox),
                          accessories: device.accessories ?? "",
                        }));
                      }}
                      className={clsx(
                        "rounded-xl border px-3 py-2 text-start text-xs transition",
                        values.deviceId === device.id
                          ? "border-brand-500 bg-brand-50 text-brand-800"
                          : "border-ink-200 hover:border-brand-300",
                      )}
                    >
                      <span className="block font-bold">{device.deviceType}</span>
                      <span className="block text-ink-500">
                        {[device.brand, device.model].filter(Boolean).join(" ") || device.code}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {!values.deviceId ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectInput
                  label="نوع الجهاز"
                  value={values.deviceType}
                  onChange={(event) => update("deviceType", event.target.value)}
                  placeholder="اختر نوع الجهاز"
                  options={DEVICE_TYPES.map((item) => ({ value: item, label: item }))}
                  required
                />
                <TextInput
                  label="المقاس"
                  value={values.category}
                  onChange={(event) => update("category", event.target.value)}
                  hint="مثال: 32 بوصة"
                />
                <TextInput label="الشركة المصنعة" value={values.brand} onChange={(event) => update("brand", event.target.value)} />
                <TextInput label="الموديل" value={values.model} onChange={(event) => update("model", event.target.value)} />
                <TextInput
                  label="الرقم التسلسلي"
                  value={values.serial}
                  onChange={(event) => update("serial", event.target.value)}
                  dir="ltr"
                  className="text-start"
                />
                <TextInput
                  label="رقم التعريف الخاص بالجهاز"
                  value={values.imei}
                  onChange={(event) => update("imei", event.target.value)}
                  dir="ltr"
                  className="text-start"
                />
                <TextInput label="اللون" value={values.color} onChange={(event) => update("color", event.target.value)} />
              </div>
            ) : (
              <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800">
                تم اختيار جهاز مسجّل مسبقًا. اضغط عليه مرة أخرى لإلغاء الاختيار وإدخال جهاز جديد.
              </p>
            )}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-4">
            <TextArea
              label="وصف العطل"
              value={values.faultDescription}
              onChange={(event) => update("faultDescription", event.target.value)}
              rows={4}
              error={errors.faultDescription}
              required
              autoFocus
            />
            <div className="flex flex-col gap-2">
              <TextInput
                label="الخدمة المطلوبة"
                value={values.serviceName}
                onChange={(event) => update("serviceName", event.target.value)}
                hint="مثال: تغيير شاشة، إصلاح لوحة، تنظيف داخلي"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => update("serviceName", "صيانة عامة")}
              >
                صيانة عامة
              </Button>
            </div>
            <TextArea
              label="ملاحظات العميل"
              value={values.customerNotes}
              onChange={(event) => update("customerNotes", event.target.value)}
            />
          </div>
        ) : null}

        {step === 3 ? (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectInput
                label="حالة الجهاز الخارجية"
                value={values.bodyCondition}
                onChange={(event) => update("bodyCondition", event.target.value)}
                placeholder="اختر الحالة"
                options={CONDITIONS.map((item) => ({ value: item, label: item }))}
              />
              <SelectInput
                label="حالة الشاشة"
                value={values.screenCondition}
                onChange={(event) => update("screenCondition", event.target.value)}
                placeholder="اختر الحالة"
                options={CONDITIONS.map((item) => ({ value: item, label: item }))}
              />
              <SelectInput
                label="حالة البطارية"
                value={values.batteryCondition}
                onChange={(event) => update("batteryCondition", event.target.value)}
                placeholder="اختر الحالة"
                options={CONDITIONS.map((item) => ({ value: item, label: item }))}
              />
            </div>

            <div>
              <SectionTitle>الملحقات المستلمة مع الجهاز</SectionTitle>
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

            <TextInput
              label="ملحقات أخرى"
              value={values.accessories}
              onChange={(event) => update("accessories", event.target.value)}
              hint="مثال: حافظة، بطاقة ذاكرة، ريموت"
            />
            <TextArea
              label="حالة الجهاز عند الاستلام"
              value={values.conditionOnReceive}
              onChange={(event) => update("conditionOnReceive", event.target.value)}
              hint="سجّل أي خدوش أو كسور أو ملاحظات ظاهرية لحماية المركز والعميل."
            />
          </div>
        ) : null}

        {step === 4 ? (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="التكلفة التقديرية"
                value={values.estimatedCost}
                onChange={(event) => update("estimatedCost", event.target.value)}
                inputMode="decimal"
                error={errors.estimatedCost}
              />
              <TextInput
                label="العربون المدفوع"
                value={values.deposit}
                onChange={(event) => update("deposit", event.target.value)}
                inputMode="decimal"
                error={errors.deposit}
              />
              {deposit > 0 ? (
                <SelectInput
                  label="طريقة دفع العربون"
                  value={values.depositMethod}
                  onChange={(event) => update("depositMethod", event.target.value as FormState["depositMethod"])}
                  options={PAYMENT_METHODS.map((item) => ({ value: item, label: item }))}
                />
              ) : null}
              <TextInput
                label="موعد التسليم المتوقع"
                type="date"
                value={values.expectedDeliveryAt}
                onChange={(event) => update("expectedDeliveryAt", event.target.value)}
              />
            </div>

            <div className="rounded-xl bg-ink-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-600">التكلفة التقديرية</span>
                <span className="font-bold">{formatMoney(estimatedCost)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-sm">
                <span className="text-ink-600">العربون</span>
                <span className="font-bold">{formatMoney(deposit)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-ink-200 pt-2 text-base">
                <span className="font-semibold text-ink-700">المتبقي</span>
                <span className="font-extrabold text-brand-700">{formatMoney(remaining)}</span>
              </div>
            </div>
          </div>
        ) : null}

        {step === 5 ? (
          <div className="flex flex-col gap-4">
            <CheckboxInput
              label="طباعة إيصال الاستلام وملصق الجهاز بعد الحفظ"
              description="تُرسل المستندات إلى برنامج الطباعة المحلي المتصل بطابعات المركز."
              checked={values.print}
              onChange={(event) => update("print", event.target.checked)}
            />

            <div className="rounded-xl border border-ink-200 p-4">
              <SectionTitle>مراجعة البيانات قبل الحفظ</SectionTitle>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <Review label="العميل" value={values.customerName} />
                <Review label="رقم الهاتف" value={values.customerPhone} />
                <Review
                  label="الجهاز"
                  value={
                    values.deviceId
                      ? (customerDevices?.items ?? []).find((device) => device.id === values.deviceId)?.deviceType ?? "جهاز مسجّل"
                      : [values.deviceType, values.brand, values.model].filter(Boolean).join(" ")
                  }
                />
                <Review label="الرقم التسلسلي" value={values.serial} />
                <Review label="وصف العطل" value={values.faultDescription} />
                <Review label="التكلفة التقديرية" value={formatMoney(estimatedCost)} />
                <Review label="العربون" value={formatMoney(deposit)} />
                <Review label="المتبقي" value={formatMoney(remaining)} />
              </dl>
            </div>
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-between gap-2 border-t border-ink-200 pt-4">
          <Button variant="outline" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0 || saving}>
            السابق
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={goNext}>التالي</Button>
          ) : (
            <Button
              onClick={() => void submit()}
              loading={saving}
              icon={values.print ? <Printer className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            >
              حفظ واستلام الجهاز
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}

function Review({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-ink-100 py-1.5">
      <dt className="shrink-0 text-xs font-semibold text-ink-500">{label}</dt>
      <dd className="text-end font-medium text-ink-800">{value || "—"}</dd>
    </div>
  );
}
