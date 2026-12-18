import "server-only";

import { formatMoneyPlain, formatShortDate, formatTime } from "@/lib/format";
import { DEFAULT_SHOP_SETTINGS, LOCKED_DEVICE_LABEL } from "@/lib/server/settings";
import type {
  Invoice,
  InvoiceSettings,
  PrintDocument,
  PrintBlock,
  PrintingSettings,
  Repair,
  ShopSettings,
} from "@/lib/types";
import { repairAccessoriesText, repairFaultsText } from "@/lib/types";

/**
 * بناء المستندات المطبوعة كتمثيل مجرّد (كتل) يفسّره برنامج الطباعة المحلي،
 * وتعرضه الواجهة أيضًا في معاينة الطباعة. كل النصوص عربية.
 */

const FACEBOOK_PAGE_URL = "https://2m-electronics-demo.vercel.app";

function paperWidthMm(settings: InvoiceSettings): number {
  if (settings.paperWidth === "58mm") return 58;
  if (settings.paperWidth === "A4") return 210;
  return 80;
}

function printedShopName(shop: ShopSettings): string {
  const name = shop.shopName?.trim() || "";
  const compact = name.replace(/[\s\-_.]/g, "").toLowerCase();
  if (!name || compact === "2m" || compact === "2melectronics" || compact === "مركز2m") {
    return DEFAULT_SHOP_SETTINGS.shopName;
  }
  return name;
}

function shopHeader(shop: ShopSettings, invoiceSettings: InvoiceSettings): PrintBlock[] {
  const blocks: PrintBlock[] = [];
  if (invoiceSettings.showLogo) blocks.push({ t: "logo", heightMm: 16 });
  blocks.push({ t: "brand" });
  if (shop.address) blocks.push({ t: "text", text: shop.address, align: "center", size: "xs" });
  const phones = [shop.phone, shop.phone2].filter(Boolean).join(" - ");
  if (phones) blocks.push({ t: "text", text: `هاتف: ${phones}`, align: "center", size: "xs" });
  const socials = [shop.website, shop.facebook, shop.instagram, shop.whatsapp].filter(Boolean);
  if (socials.length) {
    blocks.push({ t: "text", text: socials.join(" | "), align: "center", size: "xs" });
  }
  blocks.push({ t: "line" });
  return blocks;
}

export function buildInvoiceDocument(params: {
  invoice: Invoice;
  shop: ShopSettings;
  invoiceSettings: InvoiceSettings;
  appUrl: string;
}): PrintDocument {
  const { invoice, shop, invoiceSettings } = params;
  const currency = shop.currency;
  const blocks: PrintBlock[] = [
    ...shopHeader(shop, invoiceSettings),
    { t: "text", text: "فاتورة بيع", align: "center", bold: true, size: "md" },
    { t: "kv", label: "رقم الفاتورة", value: invoice.number },
    { t: "kv", label: "التاريخ", value: formatShortDate(invoice.createdAt) },
    { t: "kv", label: "الوقت", value: formatTime(invoice.createdAt) },
    { t: "kv", label: "الموظف", value: invoice.createdByName },
    { t: "kv", label: "العميل", value: invoice.customerName || "عميل نقدي" },
  ];
  if (invoice.customerPhone) blocks.push({ t: "kv", label: "الهاتف", value: invoice.customerPhone });
  blocks.push({ t: "line" });
  // لا نستخدم table بصفوف string[][] لأن Firestore يرفض المصفوفات المتداخلة داخل مستند مهمة الطباعة.
  blocks.push({ t: "text", text: "الأصناف", align: "center", bold: true, size: "sm" });
  for (const item of invoice.items ?? []) {
    const name = String(item.name ?? "").trim() || "صنف";
    const qty = Number(item.quantity) || 0;
    blocks.push({ t: "text", text: name, align: "right", bold: true, size: "sm" });
    blocks.push({
      t: "text",
      text: `${qty} × ${formatMoneyPlain(item.unitPrice, currency)} = ${formatMoneyPlain(item.total, currency)}`,
      align: "right",
      size: "xs",
    });
  }
  blocks.push({ t: "line" });
  blocks.push({ t: "total", label: "الإجمالي قبل الخصم", value: formatMoneyPlain(invoice.subtotal, currency) });
  if (invoice.discount > 0) {
    blocks.push({ t: "total", label: "الخصم", value: formatMoneyPlain(invoice.discount, currency) });
  }
  blocks.push({ t: "total", label: "الإجمالي المستحق", value: formatMoneyPlain(invoice.total, currency), strong: true });
  blocks.push({ t: "total", label: "المدفوع", value: formatMoneyPlain(invoice.paid, currency) });
  blocks.push({ t: "total", label: "المتبقي", value: formatMoneyPlain(invoice.remaining, currency), strong: invoice.remaining > 0 });
  blocks.push({ t: "kv", label: "طريقة الدفع", value: invoice.paymentMethod });
  if (invoice.notes) {
    blocks.push({ t: "line" });
    blocks.push({ t: "text", text: `ملاحظات: ${invoice.notes}`, align: "right", size: "xs" });
  }
  blocks.push({ t: "line" });
  if (invoiceSettings.saleTerms) {
    blocks.push({ t: "text", text: invoiceSettings.saleTerms, align: "center", size: "xs" });
  }
  blocks.push({ t: "qr", data: FACEBOOK_PAGE_URL, sizeMm: 22 });
  blocks.push({ t: "text", text: "صفحتنا على فيسبوك", align: "center", size: "xs" });
  if (invoiceSettings.thanksMessage) {
    blocks.push({ t: "text", text: invoiceSettings.thanksMessage, align: "center", bold: true, size: "sm" });
  }
  if (invoiceSettings.footerText) {
    blocks.push({ t: "text", text: invoiceSettings.footerText, align: "center", size: "xs" });
  }
  blocks.push({ t: "space", mm: 6 });

  return { kind: "receipt", widthMm: paperWidthMm(invoiceSettings), blocks };
}

export function buildRepairReceiptDocument(params: {
  repair: Repair;
  shop: ShopSettings;
  invoiceSettings: InvoiceSettings;
  appUrl: string;
}): PrintDocument {
  const { repair, shop, invoiceSettings, appUrl } = params;
  const currency = shop.currency;
  const blocks: PrintBlock[] = [
    ...shopHeader(shop, invoiceSettings),
    { t: "text", text: "إيصال استلام جهاز", align: "center", bold: true, size: "md" },
    { t: "kv", label: "رقم العملية", value: repair.number },
    { t: "kv", label: "التاريخ", value: formatShortDate(repair.receivedAt) },
    { t: "kv", label: "الوقت", value: formatTime(repair.receivedAt) },
    { t: "line" },
    { t: "kv", label: "اسم العميل", value: repair.customerName },
    { t: "kv", label: "رقم الهاتف", value: repair.customerPhone },
    { t: "line" },
    { t: "kv", label: "نوع الجهاز", value: repair.device.deviceType },
  ];
  if (repair.device.brand) blocks.push({ t: "kv", label: "الشركة المصنعة", value: repair.device.brand });
  if (repair.device.model) blocks.push({ t: "kv", label: "الموديل", value: repair.device.model });
  if (repair.device.serial) blocks.push({ t: "kv", label: "الرقم التسلسلي", value: repair.device.serial });
  if (repair.device.imei) blocks.push({ t: "kv", label: "رقم التعريف", value: repair.device.imei });
  if (repair.device.color) blocks.push({ t: "kv", label: "اللون", value: repair.device.color });
  blocks.push({ t: "line" });
  blocks.push({ t: "text", text: "وصف العطل:", align: "right", bold: true, size: "sm" });
  blocks.push({ t: "text", text: repairFaultsText(repair), align: "right", size: "xs" });
  if (repair.conditionOnReceive) {
    blocks.push({ t: "text", text: "حالة الجهاز عند الاستلام:", align: "right", bold: true, size: "sm" });
    blocks.push({ t: "text", text: repair.conditionOnReceive, align: "right", size: "xs" });
  }
  {
    const accessories = repairAccessoriesText(repair);
    if (accessories) {
      blocks.push({ t: "kv", label: "الملحقات", value: accessories });
    }
  }
  if (repair.customerNotes) {
    blocks.push({ t: "text", text: `ملاحظات: ${repair.customerNotes}`, align: "right", size: "xs" });
  }
  blocks.push({ t: "line" });
  if (repair.estimatedCost > 0) {
    blocks.push({ t: "total", label: "التكلفة التقديرية", value: formatMoneyPlain(repair.estimatedCost, currency) });
  }
  if (repair.deposit > 0) {
    blocks.push({ t: "total", label: "العربون المدفوع", value: formatMoneyPlain(repair.deposit, currency) });
    blocks.push({ t: "total", label: "المتبقي", value: formatMoneyPlain(repair.remaining, currency), strong: true });
  }
  if (repair.expectedDeliveryAt) {
    blocks.push({ t: "kv", label: "موعد التسليم المتوقع", value: formatShortDate(repair.expectedDeliveryAt) });
  }
  blocks.push({ t: "kv", label: "الموظف المستلم", value: repair.receivedByName });
  blocks.push({ t: "line" });
  blocks.push({ t: "qr", data: `${appUrl}/repairs/${repair.id}`, sizeMm: 24 });
  blocks.push({ t: "text", text: "امسح الرمز لمتابعة حالة الجهاز", align: "center", size: "xs" });
  if (invoiceSettings.deliveryTerms) {
    blocks.push({ t: "text", text: invoiceSettings.deliveryTerms, align: "center", size: "xs" });
  }
  blocks.push({ t: "space", mm: 6 });

  return { kind: "receipt", widthMm: paperWidthMm(invoiceSettings), blocks };
}

export function buildDeliveryReceiptDocument(params: {
  repair: Repair;
  shop: ShopSettings;
  invoiceSettings: InvoiceSettings;
  appUrl: string;
}): PrintDocument {
  const { repair, shop, invoiceSettings } = params;
  const currency = shop.currency;
  const blocks: PrintBlock[] = [
    ...shopHeader(shop, invoiceSettings),
    { t: "text", text: "إيصال تسليم جهاز", align: "center", bold: true, size: "md" },
    { t: "kv", label: "رقم العملية", value: repair.number },
    { t: "kv", label: "تاريخ التسليم", value: formatShortDate(repair.deliveredAt ?? new Date().toISOString()) },
    { t: "kv", label: "وقت التسليم", value: formatTime(repair.deliveredAt ?? new Date().toISOString()) },
    { t: "line" },
    { t: "kv", label: "اسم العميل", value: repair.customerName },
    { t: "kv", label: "رقم الهاتف", value: repair.customerPhone },
    { t: "line" },
    { t: "kv", label: "نوع الجهاز", value: repair.device.deviceType },
  ];
  if (repair.device.brand) blocks.push({ t: "kv", label: "الشركة المصنعة", value: repair.device.brand });
  if (repair.device.model) blocks.push({ t: "kv", label: "الموديل", value: repair.device.model });
  if (repair.device.serial) blocks.push({ t: "kv", label: "الرقم التسلسلي", value: repair.device.serial });
  {
    const accessories = repairAccessoriesText(repair);
    if (accessories) {
      blocks.push({ t: "kv", label: "الملحقات", value: accessories });
    }
  }
  blocks.push({ t: "line" });
  if (repair.serviceName) blocks.push({ t: "kv", label: "الخدمة", value: repair.serviceName });
  if (repair.technicianNotes) {
    blocks.push({ t: "text", text: `ملاحظات الفني: ${repair.technicianNotes}`, align: "right", size: "xs" });
  }
  blocks.push({ t: "total", label: "قيمة الصيانة", value: formatMoneyPlain(repair.finalCost, currency) });
  if (repair.discount > 0) {
    blocks.push({ t: "total", label: "الخصم", value: formatMoneyPlain(repair.discount, currency) });
  }
  blocks.push({ t: "total", label: "المدفوع", value: formatMoneyPlain(repair.paid, currency) });
  blocks.push({ t: "total", label: "المتبقي", value: formatMoneyPlain(repair.remaining, currency), strong: repair.remaining > 0 });
  if (repair.paymentMethod) blocks.push({ t: "kv", label: "طريقة الدفع", value: repair.paymentMethod });
  blocks.push({ t: "kv", label: "الموظف", value: repair.deliveredByName ?? repair.receivedByName });
  if (repair.deliveryNotes) {
    blocks.push({ t: "text", text: `ملاحظات: ${repair.deliveryNotes}`, align: "right", size: "xs" });
  }
  blocks.push({ t: "line" });
  if (invoiceSettings.deliveryTerms) {
    blocks.push({ t: "text", text: invoiceSettings.deliveryTerms, align: "center", size: "xs" });
  }
  blocks.push({ t: "qr", data: FACEBOOK_PAGE_URL, sizeMm: 20 });
  blocks.push({ t: "text", text: "صفحتنا على فيسبوك", align: "center", size: "xs" });
  if (invoiceSettings.thanksMessage) {
    blocks.push({ t: "text", text: invoiceSettings.thanksMessage, align: "center", bold: true, size: "sm" });
  }
  blocks.push({ t: "space", mm: 6 });

  return { kind: "receipt", widthMm: paperWidthMm(invoiceSettings), blocks };
}

export function buildDeviceLabelDocument(params: {
  repair: Repair;
  shop: ShopSettings;
  printing: PrintingSettings;
  appUrl: string;
}): PrintDocument {
  const { repair } = params;
  const accessories = repairAccessoriesText(repair);
  const deviceType = repair.device.deviceType || "";
  // برنامج الطباعة يعرض ٤ سطور فقط على الملصق — ندمج الملحقات جوا السطور دي بدون تعديله.
  const customerLine =
    accessories && deviceType
      ? `${repair.customerName || ""} · ${deviceType}`.trim()
      : repair.customerName || "";
  const fourthLine = accessories
    ? ({ t: "kv", label: "ملحقات", value: accessories } as const)
    : ({ t: "kv", label: "النوع", value: deviceType } as const);
  const blocks: PrintBlock[] = [
    { t: "brand" },
    { t: "kv", label: "التاريخ", value: formatShortDate(repair.receivedAt) },
    { t: "kv", label: "العميل", value: customerLine },
    fourthLine,
  ];

  const fontSizeRaw = Number(params.printing.label?.fontSize);
  const fontSize = fontSizeRaw >= 8 && fontSizeRaw <= 24 ? Math.round(fontSizeRaw) : 12;

  return {
    kind: "label",
    widthMm: LOCKED_DEVICE_LABEL.widthMm,
    heightMm: LOCKED_DEVICE_LABEL.heightMm,
    // أفقي بدون دوران — نفس قفل إعدادات الملصق في المحل.
    orientation: LOCKED_DEVICE_LABEL.orientation,
    rotate: LOCKED_DEVICE_LABEL.rotate,
    fontSize,
    blocks,
  };
}
