import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import type { SessionUser } from "@/lib/types";

import { col } from "./collections";
import { pruneUndefined } from "./sanitize";

export interface AuditInput {
  user: SessionUser;
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip?: string;
}

/** يسجّل العملية في سجل العمليات دون أن يُفشل العملية الأصلية عند حدوث خطأ. */
export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    await col.auditLogs().add(
      pruneUndefined({
        userUid: input.user.uid,
        userName: input.user.name,
        userRole: input.user.role,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        entityLabel: input.entityLabel,
        before: input.before ?? null,
        after: input.after ?? null,
        ip: input.ip,
        at: FieldValue.serverTimestamp(),
      }),
    );
  } catch (error) {
    console.error("[تعذّر كتابة سجل العمليات]", error);
  }
}

/** يقارن كائنين ويعيد الحقول المتغيّرة فقط لتصغير حجم السجل. */
export function diffFields(
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
  fields: string[],
): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const field of fields) {
    const previous = before?.[field];
    const next = after[field];
    if (JSON.stringify(previous ?? null) !== JSON.stringify(next ?? null)) {
      b[field] = previous ?? null;
      a[field] = next ?? null;
    }
  }
  return { before: b, after: a };
}
