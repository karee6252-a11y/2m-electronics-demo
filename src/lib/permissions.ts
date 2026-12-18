import type { UserRole } from "./types";

/**
 * مصفوفة الصلاحيات المركزية.
 * تُستخدم في الخادم (للمنع الفعلي) وفي الواجهة (لإخفاء ما لا يُسمح به).
 * المرجع الوحيد للحقيقة هو الخادم.
 */
export const PERMISSIONS = [
  // العملاء
  "customers.view",
  "customers.create",
  "customers.update",
  "customers.archive",
  // الأجهزة
  "devices.view",
  "devices.create",
  "devices.update",
  "devices.archive",
  // الصيانة
  "repairs.view",
  "repairs.create",
  "repairs.updateStatus",
  "repairs.updateDetails",
  "repairs.deliver",
  "repairs.archive",
  "repairs.editClosed",
  // المبيعات
  "invoices.view",
  "invoices.create",
  "invoices.update",
  "invoices.cancel",
  "invoices.archive",
  // المنتجات والمخزن
  "products.view",
  "products.create",
  "products.update",
  "products.archive",
  "products.viewCost",
  "products.editCost",
  "stock.view",
  "stock.adjust",
  // الموردون
  "suppliers.view",
  "suppliers.manage",
  // فواتير المشتريات (فيها أسعار التكلفة: للمدير فقط)
  "purchases.view",
  "purchases.create",
  "purchases.cancel",
  // المدفوعات والمصروفات
  "payments.view",
  "payments.create",
  "expenses.view",
  "expenses.manage",
  // التقارير
  "reports.operational",
  "reports.financial",
  "reports.export",
  // النظام
  "users.manage",
  "settings.view",
  "settings.manage",
  "printing.settings",
  "printing.print",
  "printing.reprint",
  "printing.queue.view",
  "printing.queue.retry",
  "notifications.view",
  "audit.view",
  "records.delete",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ADMIN_PERMISSIONS: ReadonlySet<Permission> = new Set(PERMISSIONS);

const SALES_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  "customers.view",
  "customers.create",
  "customers.update",
  "devices.view",
  "devices.create",
  "devices.update",
  "repairs.view",
  "repairs.create",
  "repairs.updateStatus",
  "repairs.updateDetails",
  "repairs.deliver",
  "invoices.view",
  "invoices.create",
  "products.view",
  "suppliers.view",
  "payments.view",
  "payments.create",
  "reports.operational",
  "printing.print",
  "printing.queue.view",
  "notifications.view",
  "settings.view",
]);

export function permissionsFor(role: UserRole): ReadonlySet<Permission> {
  return role === "admin" ? ADMIN_PERMISSIONS : SALES_PERMISSIONS;
}

export function can(role: UserRole | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return permissionsFor(role).has(permission);
}

export function canAll(role: UserRole | undefined | null, permissions: Permission[]): boolean {
  return permissions.every((permission) => can(role, permission));
}

export function canAny(role: UserRole | undefined | null, permissions: Permission[]): boolean {
  return permissions.some((permission) => can(role, permission));
}

/** الحقول السرّية التي تُحذف قبل إرسال أي بيانات إلى موظف المبيعات. */
export const SENSITIVE_PRODUCT_FIELDS = ["costPrice", "wholesalePrice", "profit", "margin", "totalCost"] as const;
export const SENSITIVE_INVOICE_FIELDS = ["totalCost", "profit"] as const;
export const SENSITIVE_INVOICE_ITEM_FIELDS = ["unitCost"] as const;
