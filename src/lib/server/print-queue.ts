import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import type { PrintDocument, PrintJobType, SessionUser } from "@/lib/types";

import { col } from "./collections";
import { pruneUndefined } from "./sanitize";

export function appUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const vercel = process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

interface EnqueueInput {
  type: PrintJobType;
  target: "receipt" | "label";
  refId: string;
  refNumber: string;
  document: PrintDocument;
  user: SessionUser;
  isReprint?: boolean;
  copies?: number;
}

/** يضيف مهمة إلى قائمة انتظار الطباعة ليلتقطها برنامج الطباعة المحلي. */
export async function enqueuePrintJob(input: EnqueueInput): Promise<string> {
  const ref = await col.printJobs().add(
    pruneUndefined({
      type: input.type,
      target: input.target,
      refId: input.refId,
      refNumber: input.refNumber,
      document: input.document,
      status: "في الانتظار",
      attempts: 0,
      isReprint: Boolean(input.isReprint),
      copies: Math.max(1, Math.min(5, input.copies ?? 1)),
      createdByUid: input.user.uid,
      createdByName: input.user.name,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }),
  );
  return ref.id;
}

/** يضيف مهمة طباعة دون إفشال العملية الأصلية إن تعذّر الطابور. */
export async function enqueuePrintJobSafely(input: EnqueueInput): Promise<string | null> {
  try {
    return await enqueuePrintJob(input);
  } catch (error) {
    console.error(`[طباعة] تعذّر إضافة مهمة ${input.type} رقم ${input.refNumber}:`, error);
    return null;
  }
}
