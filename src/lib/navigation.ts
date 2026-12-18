import type { Permission } from "./permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIconKey;
  permission: Permission;
  /** يظهر في شريط الهاتف السفلي */
  mobile?: boolean;
}

export type NavIconKey =
  | "home"
  | "sales"
  | "repairs"
  | "customers"
  | "devices"
  | "products"
  | "stock"
  | "suppliers"
  | "purchases"
  | "payments"
  | "reports"
  | "notifications"
  | "audit"
  | "users"
  | "settings"
  | "printer"
  | "search"
  | "trash"
  | "alerts";

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "الرئيسية", icon: "home", permission: "customers.view", mobile: true },
  { href: "/sales", label: "المبيعات", icon: "sales", permission: "invoices.view", mobile: true },
  { href: "/repairs", label: "الصيانة", icon: "repairs", permission: "repairs.view", mobile: true },
  { href: "/device-alerts", label: "تنبيهات الأجهزة", icon: "alerts", permission: "repairs.view" },
  { href: "/customers", label: "العملاء", icon: "customers", permission: "customers.view" },
  { href: "/devices", label: "الأجهزة", icon: "devices", permission: "devices.view" },
  { href: "/products", label: "المنتجات", icon: "products", permission: "products.view" },
  { href: "/stock", label: "المخزون", icon: "stock", permission: "stock.view" },
  { href: "/suppliers", label: "الموردون", icon: "suppliers", permission: "suppliers.view" },
  { href: "/purchases", label: "المشتريات", icon: "purchases", permission: "purchases.view" },
  { href: "/payments", label: "المدفوعات", icon: "payments", permission: "payments.view" },
  { href: "/expenses", label: "المصروفات", icon: "payments", permission: "expenses.view" },
  { href: "/reports", label: "التقارير", icon: "reports", permission: "reports.operational" },
  { href: "/print-queue", label: "قائمة الطباعة", icon: "printer", permission: "printing.queue.view" },
  { href: "/notifications", label: "الإشعارات", icon: "notifications", permission: "notifications.view", mobile: true },
  { href: "/audit", label: "سجل العمليات", icon: "audit", permission: "audit.view" },
  { href: "/delete", label: "حذف", icon: "trash", permission: "records.delete" },
  { href: "/users", label: "المستخدمون", icon: "users", permission: "users.manage" },
  { href: "/settings", label: "الإعدادات", icon: "settings", permission: "settings.view" },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
