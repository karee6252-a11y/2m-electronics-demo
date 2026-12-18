"use client";

import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSWRConfig } from "swr";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { Badge, Card, PageHeader, Pagination } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatDateTime, formatRelative } from "@/lib/format";
import { EMPTY_MESSAGES } from "@/lib/messages";
import { useList } from "@/lib/hooks/use-list";
import type { AppNotification, NotificationKind } from "@/lib/types";

const KIND_TONE: Record<NotificationKind, "brand" | "success" | "warning" | "danger" | "info" | "neutral" | "purple"> = {
  فاتورة: "brand",
  صيانة: "info",
  تسليم: "success",
  عميل: "purple",
  مخزون: "warning",
  دفعة: "success",
  تعديل: "neutral",
  إلغاء: "danger",
  نظام: "neutral",
};

export function NotificationsView() {
  const toast = useToast();
  const { user } = useAuth();
  const { mutate: globalMutate } = useSWRConfig();
  const [marking, setMarking] = useState(false);

  const list = useList<AppNotification>("/api/notifications", { limit: 20 });

  async function markAll() {
    setMarking(true);
    try {
      await api.post("/api/notifications/read", { all: true });
      void list.refresh();
      void globalMutate("/api/notifications/unread-count");
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setMarking(false);
    }
  }

  async function markOne(id: string) {
    try {
      await api.post("/api/notifications/read", { ids: [id] });
      void list.refresh();
      void globalMutate("/api/notifications/unread-count");
    } catch {
      // لا حاجة لإزعاج المستخدم عند فشل تعليم إشعار واحد كمقروء
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="الإشعارات"
        description="آخر العمليات والتنبيهات المهمة."
        icon={<Bell className="size-5" aria-hidden />}
        actions={
          <Button
            variant="outline"
            loading={marking}
            icon={<CheckCheck className="size-4" aria-hidden />}
            onClick={() => void markAll()}
          >
            تعليم الكل كمقروء
          </Button>
        }
      />

      <Card padded={false}>
        {list.loading ? (
          <SkeletonRows rows={6} />
        ) : list.error ? (
          <ErrorState message={list.error} onRetry={() => void list.refresh()} />
        ) : list.items.length === 0 ? (
          <EmptyState message={EMPTY_MESSAGES.notifications} />
        ) : (
          <ul className="divide-y divide-ink-100">
            {list.items.map((item) => {
              const unread = !item.readBy.includes(user?.uid ?? "");
              const body = (
                <div className="flex items-start gap-3">
                  <span className="mt-1.5 flex size-2 shrink-0">
                    {unread ? <span className="size-2 rounded-full bg-brand-600" /> : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-ink-800">{item.title}</p>
                      <Badge tone={KIND_TONE[item.kind] ?? "neutral"}>{item.kind}</Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-ink-600">{item.body}</p>
                    <p className="mt-1 text-xs text-ink-400" title={formatDateTime(item.createdAt)}>
                      {formatRelative(item.createdAt)}
                    </p>
                  </div>
                </div>
              );

              return (
                <li key={item.id} className={unread ? "bg-brand-50/40" : undefined}>
                  {item.link ? (
                    <Link href={item.link} onClick={() => void markOne(item.id)} className="block px-4 py-3">
                      {body}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => void markOne(item.id)} className="block w-full px-4 py-3 text-start">
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <Pagination
          page={list.page}
          hasNext={list.hasNext}
          onNext={list.next}
          onPrevious={list.previous}
          loading={list.loading}
        />
      </Card>
    </div>
  );
}
