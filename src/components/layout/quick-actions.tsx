"use client";

import { PackageCheck, Receipt, UserPlus, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/providers/auth-provider";
import { Modal } from "@/components/ui/modal";
import type { Permission } from "@/lib/permissions";

interface QuickAction {
  label: string;
  description: string;
  href: string;
  icon: React.ReactNode;
  permission: Permission;
}

const ACTIONS: QuickAction[] = [
  {
    label: "بيع جديد",
    description: "إنشاء فاتورة بيع سريعة",
    href: "/sales/new",
    icon: <Receipt className="size-5" aria-hidden />,
    permission: "invoices.create",
  },
  {
    label: "استلام جهاز",
    description: "فتح عملية صيانة جديدة",
    href: "/repairs/new",
    icon: <Wrench className="size-5" aria-hidden />,
    permission: "repairs.create",
  },
  {
    label: "إضافة عميل",
    description: "تسجيل عميل جديد",
    href: "/customers?new=1",
    icon: <UserPlus className="size-5" aria-hidden />,
    permission: "customers.create",
  },
  {
    label: "تسليم جهاز",
    description: "الأجهزة الجاهزة للاستلام",
    href: "/repairs?status=جاهز%20للاستلام",
    icon: <PackageCheck className="size-5" aria-hidden />,
    permission: "repairs.deliver",
  },
];

export function QuickActions({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { hasPermission } = useAuth();
  const router = useRouter();
  const actions = ACTIONS.filter((action) => hasPermission(action.permission));

  return (
    <Modal open={open} onClose={onClose} title="عملية جديدة" description="اختر العملية المطلوبة." size="sm">
      <ul className="flex flex-col gap-2">
        {actions.map((action) => (
          <li key={action.href}>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push(action.href);
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-ink-200 p-3 text-start transition hover:border-brand-300 hover:bg-brand-50/60"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                {action.icon}
              </span>
              <span>
                <span className="block text-sm font-bold text-ink-800">{action.label}</span>
                <span className="block text-xs text-ink-500">{action.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
