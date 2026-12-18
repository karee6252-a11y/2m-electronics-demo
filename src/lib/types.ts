/**
 * الأنواع المشتركة بين الخادم والواجهة.
 * كل الحقول الحسّاسة (التكلفة/الجملة/الربح) اختيارية لأنها لا تُرسل إطلاقًا
 * إلى أجهزة موظفي المبيعات.
 */

export type UserRole = "admin" | "sales";

export interface AppUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  lastLoginAt?: string;
}

export interface SessionUser {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

/* ------------------------------- العملاء ------------------------------- */

export interface Customer {
  id: string;
  code: string;
  name: string;
  phone: string;
  phone2?: string;
  email?: string;
  address?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdByName?: string;
  lastActivityAt?: string;
  devicesCount: number;
  invoicesCount: number;
  repairsCount: number;
  totalSales: number;
  totalDue: number;
  archived: boolean;
}

/* ------------------------------- الأجهزة ------------------------------- */

export type ConditionGrade = "ممتازة" | "جيدة" | "متوسطة" | "ضعيفة" | "تالفة";

export interface Device {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  deviceType: string;
  /** المقاس */
  category?: string;
  brand?: string;
  model?: string;
  serial?: string;
  imei?: string;
  color?: string;
  bodyCondition?: ConditionGrade;
  screenCondition?: ConditionGrade;
  batteryCondition?: ConditionGrade;
  hasCharger: boolean;
  hasCable: boolean;
  hasBox: boolean;
  accessories?: string;
  description?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdByName?: string;
  archived: boolean;
}

/* ------------------------------- الصيانة ------------------------------- */

export const REPAIR_STATUSES = [
  "تم الاستلام",
  "تحت الفحص",
  "قيد الصيانة",
  "في انتظار قطعة غيار",
  "تم الإصلاح",
  "جاهز للاستلام",
  "تم التسليم للعميل",
  "تم التسليم",
  "لم يتم الإصلاح",
  "ملغي",
] as const;

export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export {
  ACTIVE_REPAIR_STATUSES,
  isRepairActive,
  type ActiveRepairStatus,
} from "./dashboard-repairs";

export function isRepairDelivered(status: string | undefined) {
  return status === "تم التسليم" || status === "تم التسليم للعميل";
}

/** صيانة خلصت وما زال الجهاز في المركز بانتظار العميل. */
export const COMPLETED_WAITING_STATUSES = ["تم الإصلاح", "جاهز للاستلام"] as const;

export function isRepairCompletedWaiting(status: string | undefined) {
  return status === "تم الإصلاح" || status === "جاهز للاستلام";
}

export const HELD_DEVICE_ALERT_DAYS = 15;

export function repairCompletedAt(repair: Pick<Repair, "repairedAt" | "receivedAt">): string | undefined {
  return repair.repairedAt || repair.receivedAt;
}

export function heldDeviceDays(completedAt: string | undefined, now = Date.now()): number {
  if (!completedAt) return 0;
  const start = Date.parse(completedAt);
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((now - start) / (24 * 60 * 60 * 1000)));
}

export function isHeldCompletedRepair(
  repair: Pick<Repair, "status" | "archived" | "repairedAt" | "receivedAt">,
  now = Date.now(),
) {
  if (repair.archived) return false;
  if (!isRepairCompletedWaiting(repair.status)) return false;
  return heldDeviceDays(repairCompletedAt(repair), now) >= HELD_DEVICE_ALERT_DAYS;
}

export interface HeldDeviceAlert {
  id: string;
  number: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deviceId: string;
  deviceType: string;
  brand?: string;
  model?: string;
  serial?: string;
  /** المقاس المسجّل في نفس عملية الاستلام */
  size?: string;
  status: RepairStatus;
  completedAt: string;
  receivedAt: string;
  daysHeld: number;
  remaining: number;
  overdue: boolean;
}

export const PAYMENT_METHODS = ["نقدي", "بطاقة", "تحويل بنكي", "محفظة إلكترونية", "أخرى"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface RepairDeviceSnapshot {
  deviceType: string;
  category?: string;
  brand?: string;
  model?: string;
  serial?: string;
  imei?: string;
  color?: string;
}

export interface Repair {
  id: string;
  number: string;
  /** رمز لاتيني قصير يُستخدم في الباركود لأن الباركود لا يدعم الحروف العربية */
  barcode: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deviceId: string;
  device: RepairDeviceSnapshot;
  receivedAt: string;
  receivedByUid: string;
  receivedByName: string;
  faultDescription: string;
  additionalFaults?: AdditionalFault[];
  conditionOnReceive?: string;
  accessories?: string;
  hasCharger?: boolean;
  hasCable?: boolean;
  hasBox?: boolean;
  customerNotes?: string;
  technicianNotes?: string;
  serviceName?: string;
  estimatedCost: number;
  finalCost: number;
  discount: number;
  deposit: number;
  paid: number;
  remaining: number;
  paymentMethod?: PaymentMethod;
  expectedDeliveryAt?: string;
  repairedAt?: string;
  /** وقت إرسال تنبيه أن الجهاز بقاله 15 يوم بعد انتهاء الصيانة */
  heldAlertSentAt?: string;
  deliveredAt?: string;
  deliveredByName?: string;
  deliveryNotes?: string;
  status: RepairStatus;
  archived: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AdditionalFault {
  id: string;
  text: string;
  at: string;
  byName: string;
}

export function repairFaultsList(repair: Pick<Repair, "faultDescription" | "additionalFaults">): string[] {
  const main = String(repair.faultDescription ?? "").trim();
  const extra = (repair.additionalFaults ?? []).map((item) => String(item.text ?? "").trim()).filter(Boolean);
  return main ? [main, ...extra] : extra;
}

export function repairFaultsText(repair: Pick<Repair, "faultDescription" | "additionalFaults">): string {
  const items = repairFaultsList(repair);
  if (items.length <= 1) return items[0] ?? "";
  return items.map((item, index) => `${index + 1}. ${item}`).join("\n");
}

/** نص الملحقات للعرض والطباعة: الشاحن/الكابل/الكرتونة + أي ملحقات أخرى. */
export function repairAccessoriesText(
  repair: Pick<Repair, "hasCharger" | "hasCable" | "hasBox" | "accessories">,
): string {
  const parts: string[] = [];
  if (repair.hasCharger) parts.push("شاحن");
  if (repair.hasCable) parts.push("كابل");
  if (repair.hasBox) parts.push("كرتونة");
  const extra = repair.accessories?.trim();
  if (extra) parts.push(extra);
  return parts.join(" + ");
}

export interface RepairTimelineEntry {
  id: string;
  fromStatus: RepairStatus | null;
  toStatus: RepairStatus;
  byUid: string;
  byName: string;
  at: string;
  note?: string;
}

/* ------------------------------ المنتجات ------------------------------ */

export interface Product {
  id: string;
  code: string;
  barcode?: string;
  name: string;
  category?: string;
  brand?: string;
  model?: string;
  description?: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  /** أسعار سرّية: لا تُرسل لموظف المبيعات إطلاقًا */
  costPrice?: number;
  wholesalePrice?: number;
  salePrice: number;
  supplierId?: string;
  supplierName?: string;
  location?: string;
  notes?: string;
  archived: boolean;
  createdAt: string;
  updatedAt?: string;
}

export const STOCK_MOVEMENT_TYPES = [
  "إضافة للمخزون",
  "صرف من المخزون",
  "بيع",
  "مرتجع",
  "تعديل كمية",
  "جرد",
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  productCode: string;
  type: StockMovementType;
  quantity: number;
  quantityBefore: number;
  quantityAfter: number;
  reason?: string;
  refType?: "فاتورة" | "صيانة" | "يدوي" | "مشتريات";
  refId?: string;
  refNumber?: string;
  byUid: string;
  byName: string;
  at: string;
}

/* ------------------------------ الموردون ------------------------------ */

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  phone2?: string;
  email?: string;
  address?: string;
  notes?: string;
  productsCount: number;
  totalPurchases: number;
  paid: number;
  remaining: number;
  archived: boolean;
  createdAt: string;
  updatedAt?: string;
}

/* ------------------------------ الفواتير ------------------------------ */

export interface InvoiceItem {
  /** Omitted for manually priced services such as general maintenance. */
  productId?: string;
  type?: "service";
  code: string;
  name: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
  /** سرّي: للمدير فقط */
  unitCost?: number;
}

export type InvoiceStatus = "مكتملة" | "ملغاة" | "مؤرشفة";

export interface Invoice {
  id: string;
  number: string;
  /** رمز لاتيني قصير يُستخدم في الباركود */
  barcode: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  remaining: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  status: InvoiceStatus;
  /** سرّي: للمدير فقط */
  totalCost?: number;
  /** سرّي: للمدير فقط */
  profit?: number;
  archived: boolean;
}

/* --------------------------- فواتير المشتريات --------------------------- */

export interface PurchaseItem {
  productId: string;
  code: string;
  name: string;
  unit?: string;
  quantity: number;
  /** سعر شراء الوحدة من المورد */
  unitCost: number;
  total: number;
}

export type PurchaseStatus = "مكتملة" | "ملغاة";

/** فاتورة شراء واحدة من مورد واحد تحتوي على أكثر من صنف. */
export interface PurchaseInvoice {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  /** رقم فاتورة المورد الورقية (اختياري) */
  supplierInvoiceNumber?: string;
  items: PurchaseItem[];
  itemsCount: number;
  totalQuantity: number;
  total: number;
  paid: number;
  remaining: number;
  paymentMethod?: PaymentMethod;
  updateCostPrice: boolean;
  notes?: string;
  status: PurchaseStatus;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledByName?: string;
}

/* ----------------------------- المدفوعات ----------------------------- */

export interface Payment {
  id: string;
  refType: "فاتورة" | "صيانة";
  refId: string;
  refNumber: string;
  customerId?: string;
  customerName: string;
  /** قد يكون سالبًا لحركات التصحيح فقط. */
  amount: number;
  method: PaymentMethod;
  kind?: "عربون" | "دفعة" | "تصحيح";
  notes?: string;
  byUid: string;
  byName: string;
  at: string;
  /** دفعة على فاتورة/عملية أُلغيت: تبقى في السجل لكنها لا تُحتسب في أي رصيد أو إجمالي. */
  voided?: boolean;
  voidedAt?: string;
  voidReason?: string;
}

/* ----------------------------- المصروفات ----------------------------- */

export interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  notes?: string;
  byUid: string;
  byName: string;
  at: string;
  archived: boolean;
}

/* ---------------------------- الإشعارات ---------------------------- */

export type NotificationKind =
  | "فاتورة"
  | "صيانة"
  | "تسليم"
  | "عميل"
  | "مخزون"
  | "دفعة"
  | "تعديل"
  | "إلغاء"
  | "نظام";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string;
  targetRole: UserRole | "الجميع";
  readBy: string[];
  createdAt: string;
  actorName?: string;
}

/* --------------------------- سجل العمليات --------------------------- */

export interface AuditLog {
  id: string;
  userUid: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  at: string;
  ip?: string;
}

/* ----------------------------- الإعدادات ----------------------------- */

export interface ShopSettings {
  shopName: string;
  legalName?: string;
  address: string;
  phone: string;
  phone2?: string;
  email?: string;
  website?: string;
  facebook?: string;
  instagram?: string;
  whatsapp?: string;
  currency: string;
  logoPath?: string;
  whatsappReceivedMessage?: string;
  whatsappRepairedMessage?: string;
  whatsappNotRepairedMessage?: string;
  whatsappDeliveredMessage?: string;
}

export interface InvoiceSettings {
  invoicePrefix: string;
  repairPrefix: string;
  invoiceStartNumber: number;
  repairStartNumber: number;
  paperWidth: "58mm" | "80mm" | "A4";
  showLogo: boolean;
  footerText: string;
  saleTerms: string;
  thanksMessage: string;
  deliveryTerms: string;
}

export interface LabelSettings {
  widthMm: number;
  heightMm: number;
  fontSize: number;
  /** بالعرض = أفقي 35×25، واقف = طولي 25×35 */
  orientation: "landscape" | "portrait";
  /** 0 افتراضي للطباعة بالعرض. 180 لو الكلام طلع مقلوب */
  rotate: 0 | 90 | 180 | 270;
  showLogo: boolean;
  showQr: boolean;
  showBarcode: boolean;
  showCustomer: boolean;
  showDeviceType: boolean;
  showBrandModel: boolean;
  showSerial: boolean;
  showStatus: boolean;
}

export interface PrintingSettings {
  receiptPrinterName: string;
  labelPrinterName: string;
  receiptMode: "escpos" | "windows";
  labelMode: "escpos" | "windows";
  autoPrintOnReceive: boolean;
  autoPrintLabelOnReceive: boolean;
  autoPrintOnDelivery: boolean;
  autoPrintOnSale: boolean;
  label: LabelSettings;
}

export interface PrinterStatus {
  key: "receipt" | "label";
  name: string;
  connected: boolean;
  lastSeenAt?: string;
  lastError?: string;
}

/* ------------------------- قائمة انتظار الطباعة ------------------------- */

export type PrintJobType = "فاتورة" | "إيصال استلام" | "إيصال تسليم" | "ملصق جهاز";
export type PrintJobStatus = "في الانتظار" | "قيد الطباعة" | "تمت الطباعة" | "فشلت الطباعة";

export interface PrintJob {
  id: string;
  type: PrintJobType;
  target: "receipt" | "label";
  refId: string;
  refNumber: string;
  status: PrintJobStatus;
  attempts: number;
  error?: string;
  isReprint: boolean;
  createdAt: string;
  updatedAt?: string;
  printedAt?: string;
  createdByUid: string;
  createdByName: string;
  document: PrintDocument;
}

/** تمثيل مستقل عن الطابعة لمحتوى المستند، يفسّره برنامج الطباعة المحلي. */
export interface PrintDocument {
  kind: "receipt" | "label";
  widthMm: number;
  heightMm?: number;
  orientation?: "landscape" | "portrait";
  rotate?: 0 | 90 | 180 | 270;
  fontSize?: number;
  blocks: PrintBlock[];
}

export type PrintBlock =
  | { t: "logo"; heightMm?: number }
  | { t: "title"; text: string; size?: "sm" | "md" | "lg" }
  | { t: "brand" }
  | { t: "text"; text: string; align?: "right" | "center" | "left"; bold?: boolean; size?: "xs" | "sm" | "md" }
  | { t: "kv"; label: string; value: string }
  | { t: "line" }
  | { t: "space"; mm?: number }
  | {
      t: "table";
      columns: { title: string; width: number; align?: "right" | "center" | "left" }[];
      rows: string[][];
    }
  | { t: "total"; label: string; value: string; strong?: boolean }
  | { t: "qr"; data: string; sizeMm?: number }
  | { t: "barcode"; data: string; heightMm?: number };

/* ------------------------------ عام ------------------------------ */

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
  total?: number;
}
