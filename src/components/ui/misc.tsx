"use client";

import clsx from "clsx";
import { Search, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { RepairStatus } from "@/lib/types";

import { Button } from "./button";

export function PageHeader({
  title,
  description,
  actions,
  icon,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 no-print">
      <div className="flex items-start gap-3">
        {icon ? (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            {icon}
          </span>
        ) : null}
        <div>
          <h1 className="text-xl font-extrabold text-ink-900 sm:text-2xl">{title}</h1>
          {description ? <p className="mt-0.5 text-sm text-ink-500">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({
  children,
  className,
  title,
  actions,
  padded = true,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  actions?: React.ReactNode;
  padded?: boolean;
}) {
  return (
    <section className={clsx("card overflow-hidden", className)}>
      {title || actions ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-200 px-4 py-3">
          {title ? <h2 className="text-base font-bold text-ink-800">{title}</h2> : <span />}
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={padded ? "p-4" : undefined}>{children}</div>
    </section>
  );
}

const BADGE_TONES = {
  neutral: "bg-ink-100 text-ink-700",
  brand: "bg-brand-50 text-brand-700",
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  danger: "bg-rose-50 text-rose-700",
  info: "bg-sky-50 text-sky-700",
  purple: "bg-violet-50 text-violet-700",
} as const;

export type BadgeTone = keyof typeof BADGE_TONES;

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const REPAIR_STATUS_TONE: Record<RepairStatus, BadgeTone> = {
  "تم الاستلام": "info",
  "تحت الفحص": "info",
  "قيد الصيانة": "warning",
  "في انتظار قطعة غيار": "purple",
  "تم الإصلاح": "success",
  "جاهز للاستلام": "success",
  "تم التسليم للعميل": "success",
  "تم التسليم": "neutral",
  "لم يتم الإصلاح": "danger",
  ملغي: "danger",
};

export function RepairStatusBadge({ status }: { status: RepairStatus }) {
  return <Badge tone={REPAIR_STATUS_TONE[status] ?? "neutral"}>{status}</Badge>;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "بحث...",
  className,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className={clsx("relative flex items-center", className)}>
      <Search className="pointer-events-none absolute start-3 size-4 text-ink-400" aria-hidden />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="field-base ps-10 pe-9"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="مسح البحث"
          className="absolute end-2 rounded-lg p-1 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function Pagination({
  page,
  hasNext,
  onPrevious,
  onNext,
  loading,
}: {
  page: number;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  loading?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-ink-200 px-4 py-3 no-print">
      <span className="text-xs font-semibold text-ink-500">الصفحة {page}</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={onPrevious} disabled={page <= 1 || loading}>
          السابق
        </Button>
        <Button variant="outline" size="sm" onClick={onNext} disabled={!hasNext || loading}>
          التالي
        </Button>
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "brand",
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: BadgeTone;
  href?: string;
}) {
  const content = (
    <div className="card flex items-center gap-3 p-4 transition hover:border-brand-300">
      {icon ? (
        <span className={clsx("flex size-11 shrink-0 items-center justify-center rounded-xl", BADGE_TONES[tone])}>
          {icon}
        </span>
      ) : null}
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-ink-500">{label}</p>
        <p className="mt-0.5 truncate text-lg font-extrabold text-ink-900">{value}</p>
        {hint ? <p className="truncate text-xs text-ink-400">{hint}</p> : null}
      </div>
    </div>
  );
  if (href) {
    return (
      <a href={href} className="block">
        {content}
      </a>
    );
  }
  return content;
}

export function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-ink-100 py-2 last:border-0">
      <span className="shrink-0 text-xs font-semibold text-ink-500">{label}</span>
      <span className="text-end text-sm font-medium text-ink-800">{value || "—"}</span>
    </div>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-sm font-bold text-ink-700">{children}</h3>;
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: T; label: string; badge?: number }[];
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-ink-100 p-1 no-print">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={clsx(
            "flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition",
            active === tab.key ? "bg-white text-brand-700 shadow-sm" : "text-ink-600 hover:text-ink-900",
          )}
        >
          {tab.label}
          {typeof tab.badge === "number" && tab.badge > 0 ? (
            <span className="ms-1.5 rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700">
              {tab.badge}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
