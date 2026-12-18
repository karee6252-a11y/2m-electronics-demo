import { api } from "@/lib/api-client";
import type { ShopSettings } from "@/lib/types";
import {
  DEFAULT_WHATSAPP_DELIVERED_MESSAGE,
  DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE,
  DEFAULT_WHATSAPP_RECEIVED_MESSAGE,
  DEFAULT_WHATSAPP_REPAIRED_MESSAGE,
  fillWhatsAppTemplate,
} from "@/lib/whatsapp-templates";

export {
  DEFAULT_WHATSAPP_DELIVERED_MESSAGE,
  DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE,
  DEFAULT_WHATSAPP_RECEIVED_MESSAGE,
  DEFAULT_WHATSAPP_REPAIRED_MESSAGE,
  fillWhatsAppTemplate,
} from "@/lib/whatsapp-templates";

function toAsciiDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776));
}

export function toWhatsAppPhone(raw: string): string {
  let digits = toAsciiDigits(String(raw ?? "")).replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("20") && digits.length >= 12) return digits;
  if (digits.startsWith("0") && digits.length === 11) return `2${digits}`;
  if (digits.length === 10 && digits.startsWith("1")) return `20${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `20${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const intl = toWhatsAppPhone(phone);
  if (intl.length < 11) return null;
  const text = encodeURIComponent(message ?? "");
  return `https://api.whatsapp.com/send?phone=${intl}&text=${text}`;
}

export function openBlankTab(): Window | null {
  if (typeof window === "undefined") return null;
  return window.open("about:blank", "_blank");
}

function navigateTab(tab: Window, url: string): boolean {
  try {
    tab.focus();
    const payload = JSON.stringify(url);
    tab.document.open();
    tab.document.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>WhatsApp</title></head><body><script>location.replace(${payload});</script></body></html>`,
    );
    tab.document.close();
    return true;
  } catch {
    try {
      tab.location.replace(url);
      tab.focus();
      return true;
    } catch {
      return false;
    }
  }
}

export function openWhatsApp(phone: string, message: string, tab?: Window | null): boolean {
  const url = buildWhatsAppUrl(phone, message);
  if (!url) {
    tab?.close();
    return false;
  }

  if (tab && !tab.closed && navigateTab(tab, url)) return true;
  tab?.close();

  const popup = window.open(url, "_blank");
  if (popup) {
    popup.focus();
    return true;
  }

  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

let templatesRequest: Promise<
  Pick<
    ShopSettings,
    | "whatsappReceivedMessage"
    | "whatsappRepairedMessage"
    | "whatsappNotRepairedMessage"
    | "whatsappDeliveredMessage"
  >
> | null = null;

async function loadShopWhatsAppTemplates(): Promise<
  Pick<
    ShopSettings,
    | "whatsappReceivedMessage"
    | "whatsappRepairedMessage"
    | "whatsappNotRepairedMessage"
    | "whatsappDeliveredMessage"
  >
> {
  if (!templatesRequest) {
    templatesRequest = api
      .get<{ shop?: ShopSettings }>("/api/settings")
      .then((data) => ({
        whatsappReceivedMessage: data.shop?.whatsappReceivedMessage,
        whatsappRepairedMessage: data.shop?.whatsappRepairedMessage,
        whatsappNotRepairedMessage: data.shop?.whatsappNotRepairedMessage,
        whatsappDeliveredMessage: data.shop?.whatsappDeliveredMessage,
      }))
      .catch(() => ({}))
      .finally(() => {
        templatesRequest = null;
      });
  }
  return templatesRequest;
}

export function prefetchWhatsAppTemplates() {
  void loadShopWhatsAppTemplates();
}

export async function receivedWhatsAppMessage(params: {
  name: string;
  device: string;
  number: string;
}): Promise<string> {
  const shop = await loadShopWhatsAppTemplates();
  return fillWhatsAppTemplate(shop.whatsappReceivedMessage, params, DEFAULT_WHATSAPP_RECEIVED_MESSAGE);
}

export async function repairedWhatsAppMessage(params: {
  name: string;
  device: string;
  number: string;
}): Promise<string> {
  const shop = await loadShopWhatsAppTemplates();
  return fillWhatsAppTemplate(shop.whatsappRepairedMessage, params, DEFAULT_WHATSAPP_REPAIRED_MESSAGE);
}

export async function deliveredWhatsAppMessage(params: {
  name: string;
  device: string;
  number: string;
}): Promise<string> {
  const shop = await loadShopWhatsAppTemplates();
  return fillWhatsAppTemplate(shop.whatsappDeliveredMessage, params, DEFAULT_WHATSAPP_DELIVERED_MESSAGE);
}

export async function notRepairedWhatsAppMessage(params: {
  name: string;
  device: string;
  number: string;
}): Promise<string> {
  const shop = await loadShopWhatsAppTemplates();
  return fillWhatsAppTemplate(shop.whatsappNotRepairedMessage, params, DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE);
}

export const REPAIRED_WHATSAPP_STATUSES = new Set(["تم الإصلاح", "جاهز للاستلام"]);
export const NOT_REPAIRED_WHATSAPP_STATUSES = new Set(["لم يتم الإصلاح"]);
export const DELIVERED_WHATSAPP_STATUSES = new Set(["تم التسليم", "تم التسليم للعميل"]);
