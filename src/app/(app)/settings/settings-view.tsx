"use client";

import { MessageCircle, Printer, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";

import { Logo } from "@/components/brand/logo";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { CheckboxInput, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/ui/feedback";
import { Badge, Card, InfoRow, PageHeader, SectionTitle, Tabs } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { formatDateTime, parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import type { InvoiceSettings, PrinterStatus, PrintingSettings, ShopSettings } from "@/lib/types";
import {
  DEFAULT_WHATSAPP_DELIVERED_MESSAGE,
  DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE,
  DEFAULT_WHATSAPP_RECEIVED_MESSAGE,
  DEFAULT_WHATSAPP_REPAIRED_MESSAGE,
  WHATSAPP_TEMPLATE_HINT,
  fillWhatsAppTemplate,
} from "@/lib/whatsapp-templates";

const WHATSAPP_PREVIEW_SAMPLE = {
  name: "أحمد",
  device: "شاشة تلفزيون",
  number: "صيانة-2026-000001",
};

function WhatsAppPreview({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-ink-200 bg-ink-50/80 p-3">
      <p className="mb-1 text-[11px] font-bold tracking-wide text-ink-500">معاينة الرسالة</p>
      <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-ink-800">{text}</pre>
    </div>
  );
}

interface SettingsResponse {
  shop: ShopSettings;
  invoice: InvoiceSettings | null;
  printing: PrintingSettings | null;
  printers: PrinterStatus[];
  availablePrinters?: string[];
}

type Section = "shop" | "whatsapp" | "invoice" | "printing";

function printerOptions(available: string[] | undefined, current: string) {
  const names = [...new Set([...(available ?? []), current].map((item) => String(item).trim()).filter(Boolean))];
  return names.map((name) => ({ value: name, label: name }));
}

export function SettingsView() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("settings.manage");

  const { data, error, isLoading, mutate } = useSWR<SettingsResponse>("/api/settings");

  const [tab, setTab] = useState<Section>("shop");
  const [shop, setShop] = useState<ShopSettings | null>(null);
  const [invoice, setInvoice] = useState<InvoiceSettings | null>(null);
  const [printing, setPrinting] = useState<PrintingSettings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<Section | null>(null);

  useEffect(() => {
    if (!data) return;
    setShop(data.shop);
    setInvoice(data.invoice);
    setPrinting(data.printing);
  }, [data]);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data || !shop) return <ErrorState message="تعذّر تحميل الإعدادات." onRetry={() => void mutate()} />;

  async function save(section: Section, payload: object) {
    setErrors({});
    setSaving(section);
    const apiSection = section === "whatsapp" ? "shop" : section;
    try {
      await api.patch("/api/settings", { section: apiSection, data: payload });
      toast.success(SUCCESS_MESSAGES.saved);
      void mutate();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(null);
    }
  }

  function shopPayload() {
    if (!shop) return {};
    return {
      shopName: shop.shopName,
      legalName: shop.legalName,
      address: shop.address,
      phone: shop.phone,
      phone2: shop.phone2,
      email: shop.email,
      website: shop.website,
      facebook: shop.facebook,
      instagram: shop.instagram,
      whatsapp: shop.whatsapp,
      currency: shop.currency,
      whatsappReceivedMessage: shop.whatsappReceivedMessage ?? "",
      whatsappRepairedMessage: shop.whatsappRepairedMessage ?? "",
      whatsappNotRepairedMessage: shop.whatsappNotRepairedMessage ?? "",
      whatsappDeliveredMessage: shop.whatsappDeliveredMessage ?? "",
    };
  }

  const tabs = [
    { key: "shop" as const, label: "بيانات المحل" },
    ...(canManage
      ? [
          { key: "whatsapp" as const, label: "واتساب" },
          { key: "invoice" as const, label: "الفواتير" },
          { key: "printing" as const, label: "الطباعة والطابعات" },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="الإعدادات"
        description={
          canManage
            ? "إدارة بيانات المحل ورسائل الواتساب والفواتير والطباعة."
            : "بيانات المحل المستخدمة في الطباعة."
        }
        icon={<SettingsIcon className="size-5" aria-hidden />}
      />

      {tabs.length > 1 ? (
        <Card>
          <Tabs tabs={tabs} active={tab} onChange={setTab} />
        </Card>
      ) : null}

      {tab === "shop" ? (
        <Card title="بيانات المحل">
          <div className="mb-4 flex items-center gap-4 rounded-xl bg-brand-50/60 p-4">
            <Logo size={72} />
            <div>
              <p className="text-base font-extrabold text-ink-900">{shop.shopName}</p>
              <p className="text-xs text-ink-500">
                الشعار يُستخدم في النظام والفواتير والإيصالات والملصقات بجودته الأصلية.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              label="اسم المحل"
              value={shop.shopName}
              onChange={(event) => setShop({ ...shop, shopName: event.target.value })}
              error={errors.shopName}
              disabled={!canManage}
              required
            />
            <TextInput
              label="الاسم القانوني"
              value={shop.legalName ?? ""}
              onChange={(event) => setShop({ ...shop, legalName: event.target.value })}
              disabled={!canManage}
            />
            <TextInput
              label="العنوان"
              value={shop.address}
              onChange={(event) => setShop({ ...shop, address: event.target.value })}
              disabled={!canManage}
              wrapperClassName="sm:col-span-2"
            />
            <TextInput
              label="رقم الهاتف"
              value={shop.phone}
              onChange={(event) => setShop({ ...shop, phone: event.target.value })}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="رقم هاتف إضافي"
              value={shop.phone2 ?? ""}
              onChange={(event) => setShop({ ...shop, phone2: event.target.value })}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="البريد الإلكتروني"
              value={shop.email ?? ""}
              onChange={(event) => setShop({ ...shop, email: event.target.value })}
              error={errors.email}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="الموقع الإلكتروني"
              value={shop.website ?? ""}
              onChange={(event) => setShop({ ...shop, website: event.target.value })}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="فيسبوك"
              value={shop.facebook ?? ""}
              onChange={(event) => setShop({ ...shop, facebook: event.target.value })}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="إنستجرام"
              value={shop.instagram ?? ""}
              onChange={(event) => setShop({ ...shop, instagram: event.target.value })}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="واتساب"
              value={shop.whatsapp ?? ""}
              onChange={(event) => setShop({ ...shop, whatsapp: event.target.value })}
              dir="ltr"
              className="text-start"
              disabled={!canManage}
            />
            <TextInput
              label="العملة"
              value={shop.currency}
              onChange={(event) => setShop({ ...shop, currency: event.target.value })}
              error={errors.currency}
              disabled={!canManage}
            />
          </div>

          {canManage ? (
            <Button className="mt-4" loading={saving === "shop"} onClick={() => void save("shop", shopPayload())}>
              حفظ بيانات المحل
            </Button>
          ) : null}
        </Card>
      ) : null}

      {tab === "whatsapp" ? (
        !canManage ? (
          <ForbiddenState />
        ) : (
          <Card title="رسائل واتساب التلقائية">
            <div className="mb-4 flex items-start gap-3 rounded-xl bg-brand-50/60 p-4">
              <MessageCircle className="mt-0.5 size-5 shrink-0 text-brand-700" aria-hidden />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink-800">
                  الرسالة دي بتتفتح أوتوماتيك عند استلام الجهاز، أو لما الحالة تبقى تم الإصلاح أو جاهز للاستلام أو لم يتم
                  الإصلاح أو تم التسليم.
                </p>
                <p className="text-sm leading-relaxed text-ink-600">{WHATSAPP_TEMPLATE_HINT}</p>
              </div>
            </div>

            <div className="grid gap-6">
              <div className="grid gap-2">
                <TextArea
                  label="رسالة استلام الجهاز"
                  hint="بتتفتح بعد حفظ عملية صيانة جديدة."
                  value={shop.whatsappReceivedMessage ?? DEFAULT_WHATSAPP_RECEIVED_MESSAGE}
                  onChange={(event) => setShop({ ...shop, whatsappReceivedMessage: event.target.value })}
                  error={errors.whatsappReceivedMessage}
                  rows={10}
                />
                <WhatsAppPreview
                  text={fillWhatsAppTemplate(
                    shop.whatsappReceivedMessage,
                    WHATSAPP_PREVIEW_SAMPLE,
                    DEFAULT_WHATSAPP_RECEIVED_MESSAGE,
                  )}
                />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setShop({ ...shop, whatsappReceivedMessage: DEFAULT_WHATSAPP_RECEIVED_MESSAGE })}
                  >
                    استعادة النص الافتراضي
                  </Button>
                </div>
              </div>

              <div className="grid gap-2">
                <TextArea
                  label="رسالة الإصلاح / جاهز للاستلام"
                  hint="بتتفتح لما تغيّر الحالة إلى تم الإصلاح أو جاهز للاستلام."
                  value={shop.whatsappRepairedMessage ?? DEFAULT_WHATSAPP_REPAIRED_MESSAGE}
                  onChange={(event) => setShop({ ...shop, whatsappRepairedMessage: event.target.value })}
                  error={errors.whatsappRepairedMessage}
                  rows={10}
                />
                <WhatsAppPreview
                  text={fillWhatsAppTemplate(
                    shop.whatsappRepairedMessage,
                    WHATSAPP_PREVIEW_SAMPLE,
                    DEFAULT_WHATSAPP_REPAIRED_MESSAGE,
                  )}
                />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setShop({ ...shop, whatsappRepairedMessage: DEFAULT_WHATSAPP_REPAIRED_MESSAGE })}
                  >
                    استعادة النص الافتراضي
                  </Button>
                </div>
              </div>

              <div className="grid gap-2">
                <TextArea
                  label="رسالة لم يتم الإصلاح"
                  hint="بتتفتح لما تغيّر الحالة إلى لم يتم الإصلاح."
                  value={shop.whatsappNotRepairedMessage ?? DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE}
                  onChange={(event) => setShop({ ...shop, whatsappNotRepairedMessage: event.target.value })}
                  error={errors.whatsappNotRepairedMessage}
                  rows={10}
                />
                <WhatsAppPreview
                  text={fillWhatsAppTemplate(
                    shop.whatsappNotRepairedMessage,
                    WHATSAPP_PREVIEW_SAMPLE,
                    DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE,
                  )}
                />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() =>
                      setShop({ ...shop, whatsappNotRepairedMessage: DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE })
                    }
                  >
                    استعادة النص الافتراضي
                  </Button>
                </div>
              </div>

              <div className="grid gap-2">
                <TextArea
                  label="رسالة التسليم للعميل"
                  hint="بتتفتح لما تغيّر الحالة إلى تم التسليم للعميل أو تضغط تسليم الجهاز."
                  value={shop.whatsappDeliveredMessage ?? DEFAULT_WHATSAPP_DELIVERED_MESSAGE}
                  onChange={(event) => setShop({ ...shop, whatsappDeliveredMessage: event.target.value })}
                  error={errors.whatsappDeliveredMessage}
                  rows={10}
                />
                <WhatsAppPreview
                  text={fillWhatsAppTemplate(
                    shop.whatsappDeliveredMessage,
                    WHATSAPP_PREVIEW_SAMPLE,
                    DEFAULT_WHATSAPP_DELIVERED_MESSAGE,
                  )}
                />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setShop({ ...shop, whatsappDeliveredMessage: DEFAULT_WHATSAPP_DELIVERED_MESSAGE })}
                  >
                    استعادة النص الافتراضي
                  </Button>
                </div>
              </div>
            </div>

            <Button className="mt-4" loading={saving === "whatsapp"} onClick={() => void save("whatsapp", shopPayload())}>
              حفظ رسائل الواتساب
            </Button>
          </Card>
        )
      ) : null}

      {tab === "invoice" ? (
        !canManage || !invoice ? (
          <ForbiddenState />
        ) : (
          <Card title="إعدادات الفواتير والإيصالات">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="بادئة رقم الفاتورة"
                value={invoice.invoicePrefix}
                onChange={(event) => setInvoice({ ...invoice, invoicePrefix: event.target.value })}
                error={errors.invoicePrefix}
                hint="مثال: فاتورة-2026-000001"
                required
              />
              <TextInput
                label="بادئة رقم الصيانة"
                value={invoice.repairPrefix}
                onChange={(event) => setInvoice({ ...invoice, repairPrefix: event.target.value })}
                error={errors.repairPrefix}
                hint="مثال: صيانة-2026-000001"
                required
              />
              <TextInput
                label="بداية ترقيم الفواتير"
                value={String(invoice.invoiceStartNumber)}
                onChange={(event) =>
                  setInvoice({ ...invoice, invoiceStartNumber: Math.max(1, Math.round(parseAmount(event.target.value))) })
                }
                inputMode="numeric"
                error={errors.invoiceStartNumber}
              />
              <TextInput
                label="بداية ترقيم الصيانة"
                value={String(invoice.repairStartNumber)}
                onChange={(event) =>
                  setInvoice({ ...invoice, repairStartNumber: Math.max(1, Math.round(parseAmount(event.target.value))) })
                }
                inputMode="numeric"
                error={errors.repairStartNumber}
              />
              <SelectInput
                label="حجم الورق"
                value={invoice.paperWidth}
                onChange={(event) =>
                  setInvoice({ ...invoice, paperWidth: event.target.value as InvoiceSettings["paperWidth"] })
                }
                options={[
                  { value: "58mm", label: "حراري ٥٨ ملم" },
                  { value: "80mm", label: "حراري ٨٠ ملم" },
                  { value: "A4", label: "ورق عادي" },
                ]}
              />
              <CheckboxInput
                label="إظهار الشعار في المستندات المطبوعة"
                checked={invoice.showLogo}
                onChange={(event) => setInvoice({ ...invoice, showLogo: event.target.checked })}
                className="self-end"
              />
              <TextArea
                label="النص أسفل الفاتورة"
                value={invoice.footerText}
                onChange={(event) => setInvoice({ ...invoice, footerText: event.target.value })}
                wrapperClassName="sm:col-span-2"
              />
              <TextArea
                label="شروط البيع"
                value={invoice.saleTerms}
                onChange={(event) => setInvoice({ ...invoice, saleTerms: event.target.value })}
                wrapperClassName="sm:col-span-2"
              />
              <TextArea
                label="شروط التسليم"
                value={invoice.deliveryTerms}
                onChange={(event) => setInvoice({ ...invoice, deliveryTerms: event.target.value })}
                wrapperClassName="sm:col-span-2"
              />
              <TextInput
                label="رسالة الشكر"
                value={invoice.thanksMessage}
                onChange={(event) => setInvoice({ ...invoice, thanksMessage: event.target.value })}
                wrapperClassName="sm:col-span-2"
              />
            </div>

            <Button className="mt-4" loading={saving === "invoice"} onClick={() => void save("invoice", invoice)}>
              حفظ إعدادات الفواتير
            </Button>
          </Card>
        )
      ) : null}

      {tab === "printing" ? (
        !canManage || !printing ? (
          <ForbiddenState />
        ) : (
          <div className="flex flex-col gap-4">
            <Card title="حالة الطابعات">
              {data.printers.length === 0 ? (
                <p className="text-sm text-ink-500">
                  لم يتصل برنامج الطباعة المحلي بعد. شغّل البرنامج على جهاز المحل لتظهر حالة الطابعات هنا.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.printers.map((printer) => (
                    <div key={printer.key} className="rounded-xl border border-ink-200 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-bold text-ink-800">
                          <Printer className="size-4 text-brand-700" aria-hidden />
                          {printer.key === "receipt" ? "طابعة الفواتير" : "طابعة الملصقات"}
                        </span>
                        <Badge tone={printer.connected ? "success" : "danger"}>
                          {printer.connected ? "متصلة" : "غير متصلة"}
                        </Badge>
                      </div>
                      <InfoRow label="اسم الطابعة" value={printer.name || "—"} />
                      <InfoRow label="آخر اتصال" value={printer.lastSeenAt ? formatDateTime(printer.lastSeenAt) : "—"} />
                      {printer.lastError ? <InfoRow label="آخر خطأ" value={printer.lastError} /> : null}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title="إعدادات الطباعة">
              <SectionTitle>الطابعات</SectionTitle>
              <p className="mb-3 text-sm text-ink-600">
                طابعة الفواتير وطابعة الملصقات إعدادان منفصلان. حفظ واحدة لا يلغي الأخرى. اختر الاسم كما يظهر على جهاز المحل.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {(data.availablePrinters?.length ?? 0) > 0 || printing.receiptPrinterName ? (
                  <SelectInput
                    label="طابعة الفواتير"
                    value={printing.receiptPrinterName}
                    onChange={(event) => setPrinting({ ...printing, receiptPrinterName: event.target.value })}
                    placeholder="اختر طابعة الفواتير"
                    options={printerOptions(data.availablePrinters, printing.receiptPrinterName)}
                    hint="طابعة الفواتير: XP-80C."
                  />
                ) : (
                  <TextInput
                    label="طابعة الفواتير"
                    value={printing.receiptPrinterName}
                    onChange={(event) => setPrinting({ ...printing, receiptPrinterName: event.target.value })}
                    hint="طابعة الفواتير: XP-80C."
                  />
                )}
                {(data.availablePrinters?.length ?? 0) > 0 || printing.labelPrinterName ? (
                  <SelectInput
                    label="طابعة الملصقات"
                    value={printing.labelPrinterName}
                    onChange={(event) => setPrinting({ ...printing, labelPrinterName: event.target.value })}
                    placeholder="اختر طابعة الملصقات"
                    options={printerOptions(data.availablePrinters, printing.labelPrinterName)}
                    hint="طابعة الملصقات: Xprinter XP-365B — الاستيكر 35×25 مم بالعرض."
                  />
                ) : (
                  <TextInput
                    label="طابعة الملصقات"
                    value={printing.labelPrinterName}
                    onChange={(event) => setPrinting({ ...printing, labelPrinterName: event.target.value })}
                    hint="طابعة الملصقات: Xprinter XP-365B — الاستيكر 35×25 مم بالعرض."
                  />
                )}
                {printing.receiptPrinterName &&
                printing.labelPrinterName &&
                printing.receiptPrinterName === printing.labelPrinterName ? (
                  <p className="sm:col-span-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    نفس الطابعة مختارة للفواتير والملصقات. إذا عندك طابعتين، اختر اسمًا مختلفًا لكل واحدة من القائمة.
                  </p>
                ) : null}
                {!(data.availablePrinters && data.availablePrinters.length > 0) ? (
                  <p className="sm:col-span-2 text-xs text-ink-500">
                    شغّل برنامج الطباعة على جهاز المحل لتظهر أسماء الطابعات المعرفة في ويندوز هنا.
                  </p>
                ) : null}
                <SelectInput
                  label="طريقة الطباعة للفواتير"
                  value={printing.receiptMode}
                  onChange={(event) =>
                    setPrinting({ ...printing, receiptMode: event.target.value as PrintingSettings["receiptMode"] })
                  }
                  options={[
                    { value: "escpos", label: "أوامر الطابعة الحرارية المباشرة" },
                    { value: "windows", label: "عبر تعريف الطابعة في نظام التشغيل" },
                  ]}
                />
                <SelectInput
                  label="طريقة الطباعة للملصقات"
                  value={printing.labelMode}
                  onChange={(event) =>
                    setPrinting({ ...printing, labelMode: event.target.value as PrintingSettings["labelMode"] })
                  }
                  options={[
                    { value: "windows", label: "عبر تعريف الطابعة في نظام التشغيل" },
                    { value: "escpos", label: "أوامر الطابعة المباشرة" },
                  ]}
                />
              </div>

              <SectionTitle>الطباعة التلقائية</SectionTitle>
              <p className="text-sm text-ink-600">
                تعليم خيار الطباعة في شاشة البيع أو الاستلام أو التسليم يكفي لإرسال الإيصال للطابعة، حتى لو كان خيار الطباعة التلقائية هنا مغلقًا. إعداد الملصق أدناه ما زال يعمل كما هو.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <CheckboxInput
                  label="طباعة إيصال الاستلام عند استلام جهاز"
                  checked={printing.autoPrintOnReceive}
                  onChange={(event) => setPrinting({ ...printing, autoPrintOnReceive: event.target.checked })}
                />
                <CheckboxInput
                  label="طباعة ملصق الجهاز عند الاستلام"
                  checked={printing.autoPrintLabelOnReceive}
                  onChange={(event) => setPrinting({ ...printing, autoPrintLabelOnReceive: event.target.checked })}
                />
                <CheckboxInput
                  label="طباعة إيصال التسليم عند تسليم جهاز"
                  checked={printing.autoPrintOnDelivery}
                  onChange={(event) => setPrinting({ ...printing, autoPrintOnDelivery: event.target.checked })}
                />
                <CheckboxInput
                  label="طباعة الفاتورة عند إتمام البيع"
                  checked={printing.autoPrintOnSale}
                  onChange={(event) => setPrinting({ ...printing, autoPrintOnSale: event.target.checked })}
                />
              </div>

              <SectionTitle>ملصق الجهاز</SectionTitle>
              <p className="rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-700">
                الملصق يتطبع بالعرض 35×25 مم ويملأ الاستيكر. كبّر الخط لو الكلام صغير، بعدين احفظ واطبع تجربة.
              </p>
              <div className="mt-3 max-w-xs">
                <SelectInput
                  label="حجم خط الملصق"
                  value={String(printing.label.fontSize ?? 12)}
                  onChange={(event) =>
                    setPrinting({
                      ...printing,
                      label: { ...printing.label, fontSize: Number(event.target.value) },
                    })
                  }
                  options={[
                    { value: "8", label: "صغير (8)" },
                    { value: "12", label: "وسط (12)" },
                    { value: "16", label: "كبير (16)" },
                    { value: "20", label: "أكبر (20)" },
                    { value: "24", label: "أكبر حاجة (24)" },
                  ]}
                />
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["showLogo", "إظهار الشعار"],
                    ["showCustomer", "إظهار اسم العميل"],
                    ["showDeviceType", "إظهار نوع الجهاز"],
                    ["showBrandModel", "إظهار الشركة والموديل"],
                    ["showSerial", "إظهار الرقم التسلسلي"],
                    ["showStatus", "إظهار حالة الجهاز"],
                  ] as const
                ).map(([key, label]) => (
                  <CheckboxInput
                    key={key}
                    label={label}
                    checked={printing.label[key]}
                    onChange={(event) =>
                      setPrinting({ ...printing, label: { ...printing.label, [key]: event.target.checked } })
                    }
                  />
                ))}
              </div>

              <Button className="mt-4" loading={saving === "printing"} onClick={() => void save("printing", printing)}>
                حفظ إعدادات الطباعة
              </Button>
            </Card>
          </div>
        )
      ) : null}
    </div>
  );
}
