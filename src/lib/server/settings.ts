import "server-only";

import { isLegacyNoReturnTerms, SALE_FRIENDLY_MESSAGE } from "@/lib/invoice-terms";
import type { InvoiceSettings, PrintingSettings, ShopSettings } from "@/lib/types";
import {
  DEFAULT_WHATSAPP_DELIVERED_MESSAGE,
  DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE,
  DEFAULT_WHATSAPP_RECEIVED_MESSAGE,
  DEFAULT_WHATSAPP_REPAIRED_MESSAGE,
} from "@/lib/whatsapp-templates";

import { col } from "./collections";

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: "مركز 2M لصيانة جميع أنواع الشاشات",
  legalName: "",
  address: "",
  phone: "",
  phone2: "",
  email: "",
  website: "",
  facebook: "",
  instagram: "",
  whatsapp: "",
  currency: "ج.م",
  logoPath: "/brand/logo.png",
  whatsappReceivedMessage: DEFAULT_WHATSAPP_RECEIVED_MESSAGE,
  whatsappRepairedMessage: DEFAULT_WHATSAPP_REPAIRED_MESSAGE,
  whatsappNotRepairedMessage: DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE,
  whatsappDeliveredMessage: DEFAULT_WHATSAPP_DELIVERED_MESSAGE,
};

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  invoicePrefix: "فاتورة",
  repairPrefix: "صيانة",
  invoiceStartNumber: 1,
  repairStartNumber: 1,
  paperWidth: "80mm",
  showLogo: true,
  footerText: "نشكر لكم ثقتكم بنا.",
  saleTerms: SALE_FRIENDLY_MESSAGE,
  thanksMessage: "شكرًا لتعاملكم معنا.",
  deliveryTerms:
    "يُسلَّم الجهاز بعد الفحص والمعاينة من العميل. المركز غير مسؤول عن الأجهزة بعد مرور ٣٠ يومًا من تاريخ الإصلاح.",
};

export const SHOP_RECEIPT_PRINTER = "XP-80C";
export const SHOP_LABEL_PRINTER = "Xprinter XP-365B";

export const LOCKED_DEVICE_LABEL = {
  widthMm: 35,
  heightMm: 25,
  orientation: "landscape" as const,
  rotate: 0 as const,
};

function clampLabelFontSize(value: unknown) {
  const allowed = [8, 12, 16, 20, 24];
  const n = Number(value);
  if (!Number.isFinite(n)) return 12;
  return allowed.reduce((best, item) => (Math.abs(item - n) < Math.abs(best - n) ? item : best), 12);
}

export const DEFAULT_PRINTING_SETTINGS: PrintingSettings = {
  receiptPrinterName: SHOP_RECEIPT_PRINTER,
  labelPrinterName: SHOP_LABEL_PRINTER,
  receiptMode: "escpos",
  labelMode: "windows",
  autoPrintOnReceive: true,
  autoPrintLabelOnReceive: true,
  autoPrintOnDelivery: true,
  autoPrintOnSale: true,
  label: {
    ...LOCKED_DEVICE_LABEL,
    fontSize: 8,
    showLogo: true,
    showQr: false,
    showBarcode: false,
    showCustomer: false,
    showDeviceType: true,
    showBrandModel: false,
    showSerial: false,
    showStatus: true,
  },
};

const SETTINGS_CACHE_MS = 60_000;
const settingsCache = new Map<string, { value: unknown; expires: number }>();

export function invalidateSettingsCache(docId?: string) {
  if (!docId) {
    settingsCache.clear();
    return;
  }
  settingsCache.delete(`settings:${docId}`);
}

async function readSettings<T extends object>(docId: string, fallback: T): Promise<T> {
  const cacheKey = `settings:${docId}`;
  const cached = settingsCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.value as T;
  }
  const snapshot = await col.settings().doc(docId).get();
  if (!snapshot.exists) {
    settingsCache.set(cacheKey, { value: fallback, expires: Date.now() + SETTINGS_CACHE_MS });
    return fallback;
  }
  const data = snapshot.data() as Partial<T>;
  const merged = mergeDeep(fallback, data);
  settingsCache.set(cacheKey, { value: merged, expires: Date.now() + SETTINGS_CACHE_MS });
  return merged;
}

function mergeDeep<T extends object>(base: T, override: Partial<T>): T {
  const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(override ?? {})) {
    if (value === undefined || value === null) continue;
    const current = result[key];
    if (
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof current === "object" &&
      current !== null &&
      !Array.isArray(current)
    ) {
      result[key] = mergeDeep(current as object, value as object);
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

export const getShopSettings = () => readSettings("shop", DEFAULT_SHOP_SETTINGS);
export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  const settings = await readSettings("invoice", DEFAULT_INVOICE_SETTINGS);
  // الإعدادات المحفوظة قديمًا ما زالت تحمل نص منع الاسترجاع بعد ١٤ يومًا؛
  // نستبدله وقت القراءة حتى تظهر الرسالة الجديدة في كل فاتورة تُعرض أو تُطبع
  // (الفاتورة تُبنى من الإعدادات الحالية، ولا نعدّل أي فاتورة محفوظة).
  if (isLegacyNoReturnTerms(settings.saleTerms)) {
    return { ...settings, saleTerms: SALE_FRIENDLY_MESSAGE };
  }
  return settings;
}

export async function getPrintingSettings() {
  const printing = await readSettings("printing", DEFAULT_PRINTING_SETTINGS);
  const label = printing.label ?? DEFAULT_PRINTING_SETTINGS.label;
    printing.label = {
    ...label,
    ...LOCKED_DEVICE_LABEL,
    fontSize: clampLabelFontSize(label.fontSize),
    showQr: false,
    showBarcode: false,
    showCustomer: false,
    showBrandModel: false,
    showSerial: false,
    showDeviceType: true,
  };

  const printersChanged =
    printing.receiptPrinterName !== SHOP_RECEIPT_PRINTER ||
    printing.labelPrinterName !== SHOP_LABEL_PRINTER;
  const labelDrifted =
    Number(label.widthMm) !== LOCKED_DEVICE_LABEL.widthMm ||
    Number(label.heightMm) !== LOCKED_DEVICE_LABEL.heightMm ||
    label.orientation !== LOCKED_DEVICE_LABEL.orientation ||
    Number(label.rotate) !== LOCKED_DEVICE_LABEL.rotate;

  if (printersChanged || labelDrifted) {
    printing.receiptPrinterName = SHOP_RECEIPT_PRINTER;
    printing.labelPrinterName = SHOP_LABEL_PRINTER;
    await col.settings().doc("printing").set(
      {
        receiptPrinterName: SHOP_RECEIPT_PRINTER,
        labelPrinterName: SHOP_LABEL_PRINTER,
        label: printing.label,
      },
      { merge: true },
    );
  }

  return printing;
}

export async function getAllSettings() {
  const [shop, invoice, printing] = await Promise.all([
    getShopSettings(),
    getInvoiceSettings(),
    getPrintingSettings(),
  ]);
  return { shop, invoice, printing };
}

export async function saveSettings(docId: "shop" | "invoice" | "printing", data: object) {
  if (docId !== "printing") {
    await col.settings().doc(docId).set(data, { merge: true });
    invalidateSettingsCache(docId);
    return;
  }

  const current = await getPrintingSettings();
  const incoming = data as Partial<PrintingSettings>;
  const next = {
    ...current,
    ...incoming,
    receiptPrinterName: String(incoming.receiptPrinterName ?? "").trim() || SHOP_RECEIPT_PRINTER,
    labelPrinterName: String(incoming.labelPrinterName ?? "").trim() || SHOP_LABEL_PRINTER,
    label: {
      ...current.label,
      ...(incoming.label ?? {}),
      ...LOCKED_DEVICE_LABEL,
      fontSize: clampLabelFontSize(incoming.label?.fontSize ?? current.label.fontSize),
      showQr: false,
      showBarcode: false,
      showCustomer: false,
      showBrandModel: false,
      showSerial: false,
      showDeviceType: true,
    },
  };
  await col.settings().doc(docId).set(next, { merge: true });
  invalidateSettingsCache(docId);
}
