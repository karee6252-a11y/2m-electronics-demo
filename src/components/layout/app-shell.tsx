"use client";

import clsx from "clsx";
import { Bell, LogOut, Menu, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";

import { Logo } from "@/components/brand/logo";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/feedback";
import { can } from "@/lib/permissions";
import { isActivePath, NAV_ITEMS } from "@/lib/navigation";

import { GlobalSearch } from "./global-search";
import { NavIcon } from "./nav-icon";
import { PushNotificationsSetup } from "./push-setup";
import { QuickActions } from "./quick-actions";

const SHOP_SHORT_NAME = "مركز 2M";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, signOutUser } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);

  const { data: unread } = useSWR<{ count: number }>(user ? "/api/notifications/unread-count" : null, {
    dedupingInterval: 30_000,
    revalidateOnFocus: false,
    refreshInterval: 0,
  });
  const { data: heldAlerts } = useSWR<{
    count?: number | null;
    overdueCount?: number | null;
    hasAlerts?: boolean | null;
    initialized?: boolean;
  }>(user && can(user.role, "repairs.view") ? "/api/repairs/held-alerts/summary" : null, {
    dedupingInterval: 30_000,
    revalidateOnFocus: false,
    refreshInterval: 0,
  });

  const items = useMemo(
    () => NAV_ITEMS.filter((item) => can(user?.role, item.permission)),
    [user?.role],
  );
  const mobileItems = useMemo(() => items.filter((item) => item.mobile).slice(0, 4), [items]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState />
      </div>
    );
  }

  const roleLabel = user.role === "admin" ? "مدير" : "موظف مبيعات";

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 start-0 z-40 hidden w-64 flex-col border-e border-ink-200 bg-white lg:flex no-print">
        <div className="flex items-center gap-3 border-b border-ink-200 px-4 py-4">
          <Logo size={40} priority />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-ink-900">{SHOP_SHORT_NAME}</p>
            <p className="truncate text-[11px] text-ink-500">لصيانة جميع أنواع الشاشات</p>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3" aria-label="القائمة الرئيسية">
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={clsx(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                      active
                        ? "bg-brand-700 text-white shadow-sm"
                        : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
                    )}
                  >
                    <NavIcon name={item.icon} className="size-5 shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {item.href === "/notifications" && (unread?.count ?? 0) > 0 ? (
                      <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {unread?.count}
                      </span>
                    ) : null}
                    {item.href === "/device-alerts" && heldAlerts?.initialized && (heldAlerts?.overdueCount ?? 0) > 0 ? (
                      <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {heldAlerts?.overdueCount}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-ink-200 p-3">
          <div className="mb-2 rounded-xl bg-ink-50 px-3 py-2">
            <p className="truncate text-sm font-bold text-ink-800">{user.name}</p>
            <p className="text-xs text-ink-500">{roleLabel}</p>
          </div>
          <Button
            variant="ghost"
            className="w-full justify-start text-rose-600 hover:bg-rose-50"
            icon={<LogOut className="size-4" aria-hidden />}
            onClick={() => void signOutUser()}
          >
            تسجيل الخروج
          </Button>
        </div>
      </aside>

      {sidebarOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div className="absolute inset-0 bg-ink-900/50" onClick={() => setSidebarOpen(false)} aria-hidden />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-ink-200 px-4 py-4">
              <div className="flex items-center gap-3">
                <Logo size={36} />
                <p className="text-sm font-extrabold text-ink-900">{SHOP_SHORT_NAME}</p>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="إغلاق القائمة"
                className="rounded-lg p-2 text-ink-500 hover:bg-ink-100"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3" aria-label="القائمة الرئيسية">
              <ul className="flex flex-col gap-1">
                {items.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={clsx(
                          "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                          active ? "bg-brand-700 text-white" : "text-ink-600 hover:bg-ink-100",
                        )}
                      >
                        <NavIcon name={item.icon} className="size-5" />
                        <span className="flex-1">{item.label}</span>
                        {item.href === "/notifications" && (unread?.count ?? 0) > 0 ? (
                          <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {unread?.count}
                          </span>
                        ) : null}
                        {item.href === "/device-alerts" && heldAlerts?.initialized && (heldAlerts?.overdueCount ?? 0) > 0 ? (
                          <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {heldAlerts?.overdueCount}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <div className="border-t border-ink-200 p-3">
              <p className="mb-2 px-1 text-sm font-bold text-ink-800">{user.name}</p>
              <p className="mb-3 px-1 text-xs text-ink-500">{roleLabel}</p>
              <Button
                variant="ghost"
                className="w-full justify-start text-rose-600 hover:bg-rose-50"
                icon={<LogOut className="size-4" aria-hidden />}
                onClick={() => void signOutUser()}
              >
                تسجيل الخروج
              </Button>
            </div>
          </aside>
        </div>
      ) : null}

      <div className="lg:ps-64">
        <header className="sticky top-0 z-30 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-2 border-b border-ink-200 bg-white/90 px-3 pt-[env(safe-area-inset-top)] backdrop-blur sm:px-5 no-print">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="فتح القائمة"
            className="flex size-11 items-center justify-center rounded-xl text-ink-600 transition hover:bg-ink-100 lg:hidden"
          >
            <Menu className="size-6" aria-hidden />
          </button>

          <Logo size={32} className="lg:hidden" />

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-ink-200 bg-ink-50 px-3 text-sm text-ink-500 transition hover:border-brand-300 sm:max-w-md"
          >
            <Search className="size-4 shrink-0" aria-hidden />
            <span className="truncate">بحث...</span>
          </button>

          <div className="flex flex-1 items-center justify-end gap-1.5">
            <Button
              size="sm"
              className="hidden sm:inline-flex"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => setQuickOpen(true)}
            >
              عملية جديدة
            </Button>
            <button
              type="button"
              onClick={() => router.push("/notifications")}
              aria-label="الإشعارات"
              className="relative flex size-11 items-center justify-center rounded-xl text-ink-600 transition hover:bg-ink-100"
            >
              <Bell className="size-5" aria-hidden />
              {(unread?.count ?? 0) > 0 ? (
                <span className="absolute end-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold text-white">
                  {(unread?.count ?? 0) > 9 ? "٩+" : unread?.count}
                </span>
              ) : null}
            </button>
          </div>
        </header>

        {user.role === "admin" ? <PushNotificationsSetup /> : null}

        <main className="mx-auto w-full max-w-7xl px-3 pb-28 pt-4 sm:px-5 lg:pb-8">{children}</main>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden no-print"
        aria-label="التنقل السريع"
      >
        {mobileItems.map((item) => {
          const active = isActivePath(pathname, item.href);
          const unreadCount = item.href === "/notifications" ? (unread?.count ?? 0) : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold transition",
                active ? "text-brand-700" : "text-ink-500",
              )}
            >
              <span className="relative">
                <NavIcon name={item.icon} className="size-5" />
                {unreadCount > 0 ? (
                  <span className="absolute -end-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                    {unreadCount > 9 ? "٩+" : unreadCount}
                  </span>
                ) : null}
              </span>
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setQuickOpen(true)}
          className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold text-brand-700"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-brand-700 text-white">
            <Plus className="size-4" aria-hidden />
          </span>
          جديد
        </button>
      </nav>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickActions open={quickOpen} onClose={() => setQuickOpen(false)} />
    </div>
  );
}
