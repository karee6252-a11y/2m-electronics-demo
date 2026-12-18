export const WHATSAPP_TEMPLATE_HINT =
  "استخدم {name} لاسم العميل، و{device} لنوع الجهاز، و{number} لرقم العملية. لو سيبت الرسالة فاضية هتترسل الرسالة الافتراضية.";

export const DEFAULT_WHATSAPP_RECEIVED_MESSAGE = [
  "السلام عليكم {name}",
  "",
  "تم استلام جهازكم ({device}) للصيانة.",
  "مركز",
  "2M",
  "رقم العملية: {number}",
  "",
  "هنتواصل معاكم بعد الفحص. شكرًا لثقتكم بنا.",
].join("\n");

export const DEFAULT_WHATSAPP_REPAIRED_MESSAGE = [
  "السلام عليكم {name}",
  "",
  "تم إصلاح جهازكم ({device}) وهو جاهز للاستلام.",
  "مركز",
  "2M",
  "رقم العملية: {number}",
  "",
  "في انتظاركم.",
].join("\n");

export const DEFAULT_WHATSAPP_DELIVERED_MESSAGE = [
  "السلام عليكم {name}",
  "",
  "تم تسليم جهازكم ({device}) بنجاح.",
  "مركز",
  "2M",
  "رقم العملية: {number}",
  "",
  "شكرًا لتعاملكم معنا.",
].join("\n");

export const DEFAULT_WHATSAPP_NOT_REPAIRED_MESSAGE = [
  "السلام عليكم {name}",
  "",
  "بعد فحص جهازكم ({device}) تبيّن أنه لم يتم إصلاحه.",
  "مركز",
  "2M",
  "رقم العملية: {number}",
  "",
  "برجاء التواصل معنا لاستلام الجهاز أو مناقشة التفاصيل.",
].join("\n");

export function fillWhatsAppTemplate(
  template: string | undefined,
  params: { name: string; device: string; number: string },
  fallback: string,
): string {
  const name = params.name.trim() || "عميلنا العزيز";
  const device = params.device.trim() || "الجهاز";
  const number = String(params.number ?? "").trim();
  const source = (template ?? "").trim() || fallback;
  return source
    .replaceAll("{name}", name)
    .replaceAll("{device}", device)
    .replaceAll("{number}", number);
}
