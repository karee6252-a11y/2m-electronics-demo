"use client";

import {
  Bell,
  BellRing,
  ClipboardList,
  Cog,
  CreditCard,
  History,
  LayoutDashboard,
  Package,
  Printer,
  Receipt,
  Search,
  ShoppingCart,
  Smartphone,
  Trash2,
  Truck,
  Users,
  UserCog,
  Warehouse,
  Wrench,
} from "lucide-react";

import type { NavIconKey } from "@/lib/navigation";

const ICONS: Record<NavIconKey, React.ComponentType<{ className?: string }>> = {
  home: LayoutDashboard,
  sales: Receipt,
  repairs: Wrench,
  customers: Users,
  devices: Smartphone,
  products: Package,
  stock: Warehouse,
  suppliers: Truck,
  purchases: ShoppingCart,
  payments: CreditCard,
  reports: ClipboardList,
  notifications: Bell,
  alerts: BellRing,
  audit: History,
  users: UserCog,
  settings: Cog,
  printer: Printer,
  search: Search,
  trash: Trash2,
};

export function NavIcon({ name, className }: { name: NavIconKey; className?: string }) {
  const Component = ICONS[name] ?? LayoutDashboard;
  return <Component className={className} />;
}
