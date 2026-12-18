"use client";

import { Check, Search, UserPlus, X } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";

import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/feedback";
import { SearchInput, useDebounced } from "@/components/ui/misc";
import { buildQuery } from "@/lib/api-client";
import type { Customer, Paginated } from "@/lib/types";

/** اختيار سريع لعميل موجود مع إمكانية التحويل إلى إدخال عميل جديد. */
export function CustomerPicker({
  selected,
  onSelect,
  onClear,
  allowNew = true,
  onCreateNew,
}: {
  selected: Customer | null;
  onSelect: (customer: Customer) => void;
  onClear: () => void;
  allowNew?: boolean;
  onCreateNew?: () => void;
}) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const { data, isLoading } = useSWR<Paginated<Customer>>(
    debounced.trim().length >= 2 ? `/api/customers${buildQuery({ q: debounced.trim(), limit: 8 })}` : null,
  );

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-ink-900">{selected.name}</p>
          <p className="truncate text-xs text-ink-600" dir="ltr">
            {selected.phone}
          </p>
        </div>
        <Button variant="ghost" size="sm" icon={<X className="size-4" aria-hidden />} onClick={onClear}>
          تغيير
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <SearchInput value={query} onChange={setQuery} placeholder="ابحث عن العميل بالاسم أو رقم الهاتف..." />

      {debounced.trim().length >= 2 ? (
        isLoading ? (
          <LoadingState compact />
        ) : (data?.items ?? []).length === 0 ? (
          <div className="rounded-xl border border-dashed border-ink-300 p-4 text-center">
            <p className="text-sm text-ink-500">لا يوجد عميل مطابق.</p>
            {allowNew && onCreateNew ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
                icon={<UserPlus className="size-4" aria-hidden />}
                onClick={onCreateNew}
              >
                إدخال عميل جديد
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {(data?.items ?? []).map((customer) => (
              <li key={customer.id}>
                <button
                  type="button"
                  onClick={() => onSelect(customer)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-ink-200 px-3 py-2.5 text-start transition hover:border-brand-300 hover:bg-brand-50/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink-800">{customer.name}</span>
                    <span className="block truncate text-xs text-ink-500" dir="ltr">
                      {customer.phone}
                    </span>
                  </span>
                  <Check className="size-4 shrink-0 text-brand-600" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <p className="flex items-center gap-2 px-1 text-xs text-ink-500">
          <Search className="size-3.5" aria-hidden />
          اكتب حرفين على الأقل للبحث عن عميل مسجّل.
        </p>
      )}

      {allowNew && onCreateNew && debounced.trim().length < 2 ? (
        <Button variant="outline" size="sm" icon={<UserPlus className="size-4" aria-hidden />} onClick={onCreateNew}>
          إدخال عميل جديد
        </Button>
      ) : null}
    </div>
  );
}
