"use client";

import clsx from "clsx";

import { EMPTY_MESSAGES } from "@/lib/messages";

import { EmptyState, ErrorState, SkeletonRows } from "./feedback";

export interface Column<T> {
  key: string;
  title: string;
  align?: "start" | "center" | "end";
  className?: string;
  /** يُخفى العمود على الشاشات الصغيرة */
  hideOnMobile?: boolean;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string | undefined;
  /** بطاقة مختصرة تُعرض بدل الجدول على الهاتف */
  mobileCard?: (row: T) => React.ReactNode;
}

const ALIGN: Record<string, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error = null,
  onRetry,
  emptyMessage = EMPTY_MESSAGES.generic,
  emptyAction,
  onRowClick,
  rowClassName,
  mobileCard,
}: DataTableProps<T>) {
  if (loading) return <SkeletonRows rows={6} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (rows.length === 0) return <EmptyState message={emptyMessage} action={emptyAction} />;

  return (
    <>
      {mobileCard ? (
        <div className="flex flex-col gap-2 p-3 lg:hidden">
          {rows.map((row) => (
            <div
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={clsx(
                "rounded-xl border border-ink-200 bg-white p-3",
                onRowClick ? "cursor-pointer transition active:scale-[0.99] hover:border-brand-300" : undefined,
                rowClassName?.(row),
              )}
            >
              {mobileCard(row)}
            </div>
          ))}
        </div>
      ) : null}

      <div className={clsx("w-full overflow-x-auto", mobileCard ? "hidden lg:block" : undefined)}>
        <table className="w-full min-w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-ink-200 bg-ink-50">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={clsx(
                    "whitespace-nowrap px-4 py-3 font-semibold text-ink-600",
                    ALIGN[column.align ?? "start"],
                    column.hideOnMobile ? "hidden md:table-cell" : undefined,
                    column.className,
                  )}
                >
                  {column.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={clsx(
                  "border-b border-ink-100 last:border-0",
                  onRowClick ? "cursor-pointer transition" : undefined,
                  rowClassName?.(row) ?? (onRowClick ? "hover:bg-brand-50/60" : undefined),
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={clsx(
                      "px-4 py-3 align-middle text-ink-700",
                      ALIGN[column.align ?? "start"],
                      column.hideOnMobile ? "hidden md:table-cell" : undefined,
                      column.className,
                    )}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
