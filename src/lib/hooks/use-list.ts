"use client";

import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";

import { buildQuery, errorMessage } from "@/lib/api-client";
import type { Paginated } from "@/lib/types";

type QueryParams = Record<string, string | number | boolean | undefined | null>;

/**
 * قائمة مقسّمة إلى صفحات بالمؤشّر مع دعم البحث والتصفية.
 * تُحمّل صفحة واحدة فقط في كل مرة للحفاظ على سرعة النظام.
 */
export function useList<T extends { id: string }>(basePath: string, params: QueryParams, enabled = true) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);

  const serializedParams = JSON.stringify(params);

  const key = useMemo(() => {
    if (!enabled) return null;
    const parsed = JSON.parse(serializedParams) as QueryParams;
    return `${basePath}${buildQuery({ ...parsed, cursor: cursors[pageIndex] ?? undefined })}`;
  }, [basePath, cursors, enabled, pageIndex, serializedParams]);

  const { data, error, isLoading, mutate } = useSWR<Paginated<T>>(key);

  const reset = useCallback(() => {
    setCursors([null]);
    setPageIndex(0);
  }, []);

  const next = useCallback(() => {
    if (!data?.nextCursor) return;
    setCursors((current) => {
      const copy = [...current];
      copy[pageIndex + 1] = data.nextCursor;
      return copy;
    });
    setPageIndex((current) => current + 1);
  }, [data, pageIndex]);

  const previous = useCallback(() => {
    setPageIndex((current) => Math.max(0, current - 1));
  }, []);

  return {
    items: data?.items ?? [],
    hasNext: Boolean(data?.nextCursor),
    page: pageIndex + 1,
    loading: isLoading,
    error: error ? errorMessage(error) : null,
    refresh: mutate,
    next,
    previous,
    reset,
  };
}
