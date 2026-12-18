import type { Metadata } from "next";

import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = { title: "لا يوجد اتصال" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo size={96} priority />
      <h1 className="text-xl font-extrabold text-ink-900">لا يوجد اتصال بالإنترنت</h1>
      <p className="max-w-sm text-sm leading-relaxed text-ink-600">
        لا يوجد اتصال بالإنترنت. يرجى الاتصال بالإنترنت لإتمام هذه العملية.
      </p>
      <p className="max-w-sm text-xs text-ink-500">
        سيعمل النظام تلقائيًا بمجرد عودة الاتصال. لا يتم تنفيذ عمليات البيع أو الصيانة دون اتصال حفاظًا على دقة البيانات.
      </p>
    </main>
  );
}
