"use client";

import clsx from "clsx";
import { AlertCircle, Inbox, ShieldAlert } from "lucide-react";

import { EMPTY_MESSAGES, LOADING_MESSAGE } from "@/lib/messages";

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx("spinner", className)} aria-hidden />;
}

export function LoadingState({ message = LOADING_MESSAGE, compact = false }: { message?: string; compact?: boolean }) {
  return (
    <div
      className={clsx(
        "flex w-full flex-col items-center justify-center gap-3 text-ink-500",
        compact ? "py-8" : "py-16",
      )}
      role="status"
      aria-live="polite"
    >
      <Spinner />
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}

export function EmptyState({
  message = EMPTY_MESSAGES.generic,
  description,
  action,
  icon,
}: {
  message?: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex w-full flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="mb-1 flex size-14 items-center justify-center rounded-2xl bg-ink-100 text-ink-400">
        {icon ?? <Inbox className="size-6" aria-hidden />}
      </span>
      <p className="text-base font-semibold text-ink-700">{message}</p>
      {description ? <p className="max-w-md text-sm text-ink-500">{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex w-full flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
        <AlertCircle className="size-6" aria-hidden />
      </span>
      <p className="max-w-md text-sm font-semibold text-rose-700">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
        >
          إعادة المحاولة
        </button>
      ) : null}
    </div>
  );
}

export function ForbiddenState() {
  return (
    <div className="flex w-full flex-col items-center justify-center gap-2 px-6 py-20 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
        <ShieldAlert className="size-6" aria-hidden />
      </span>
      <p className="text-lg font-bold text-ink-800">لا تملك صلاحية الوصول إلى هذه الصفحة.</p>
      <p className="text-sm text-ink-500">يرجى التواصل مع المدير إذا كنت تحتاج إلى هذه الصلاحية.</p>
    </div>
  );
}

export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={clsx("flex flex-col gap-2 p-4", className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton h-12 w-full rounded-xl" />
      ))}
    </div>
  );
}
