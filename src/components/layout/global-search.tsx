"use client";

import { ScanLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";

import { BarcodeScannerModal } from "@/components/scanner/barcode-scanner";
import { Modal } from "@/components/ui/modal";
import { EmptyState, LoadingState } from "@/components/ui/feedback";
import { Badge, SearchInput, useDebounced } from "@/components/ui/misc";
import { buildQuery } from "@/lib/api-client";
import { EMPTY_MESSAGES } from "@/lib/messages";

interface SearchHit {
  kind: "عميل" | "جهاز" | "صيانة" | "فاتورة" | "منتج";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const debounced = useDebounced(query, 350);

  const { data, isLoading } = useSWR<{ results: SearchHit[] }>(
    open && debounced.trim().length >= 2 ? `/api/search${buildQuery({ q: debounced.trim() })}` : null,
  );

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  function go(href: string) {
    onClose();
    router.push(href);
  }

  const results = data?.results ?? [];

  return (
    <>
      <Modal open={open} onClose={onClose} title="بحث شامل" description="ابحث بالاسم أو الهاتف أو رقم الفاتورة أو رقم الصيانة أو الرقم التسلسلي." size="lg">
        <div className="flex items-center gap-2">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="اكتب كلمة البحث..."
            className="flex-1"
            autoFocus
          />
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="مسح باركود"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-ink-200 text-ink-600 transition hover:border-brand-300 hover:text-brand-700"
          >
            <ScanLine className="size-5" aria-hidden />
          </button>
        </div>

        <div className="mt-4 min-h-40">
          {query.trim().length > 0 && query.trim().length < 2 ? (
            <p className="py-8 text-center text-sm text-ink-500">اكتب حرفين على الأقل لبدء البحث.</p>
          ) : isLoading ? (
            <LoadingState compact />
          ) : debounced.trim().length >= 2 && results.length === 0 ? (
            <EmptyState message={EMPTY_MESSAGES.search} />
          ) : results.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {results.map((hit) => (
                <li key={`${hit.kind}-${hit.id}`}>
                  <button
                    type="button"
                    onClick={() => go(hit.href)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-ink-200 px-3 py-2.5 text-start transition hover:border-brand-300 hover:bg-brand-50/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-ink-800">{hit.title}</span>
                      <span className="block truncate text-xs text-ink-500">{hit.subtitle}</span>
                    </span>
                    <Badge tone="brand">{hit.kind}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-8 text-center text-sm text-ink-500">
              ابدأ بالكتابة للبحث في العملاء والأجهزة والصيانة والفواتير والمنتجات.
            </p>
          )}
        </div>
      </Modal>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          setQuery(code);
        }}
      />
    </>
  );
}
