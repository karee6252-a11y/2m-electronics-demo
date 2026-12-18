import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Expense } from "@/lib/types";
import { expenseUpdateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { pruneUndefined } from "@/lib/server/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "expenses.manage");
    const { id } = await params;
    const input = await parseBody(request, expenseUpdateSchema);

    const ref = col.expenses().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المصروف غير موجود.");

    const current = docToPlain<Expense>(snapshot);
    const next = { ...current, ...input };

    await ref.set(
      pruneUndefined({
        title: input.title,
        category: input.category,
        amount: input.amount,
        notes: input.notes,
        at: input.at ? new Date(input.at) : undefined,
        updatedAt: FieldValue.serverTimestamp(),
      }),
      { merge: true },
    );

    const changes = diffFields(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      ["title", "category", "amount", "notes"],
    );

    await writeAudit({
      user,
      action: "تعديل مصروف",
      entityType: "مصروف",
      entityId: id,
      entityLabel: next.title,
      before: changes.before,
      after: changes.after,
      ip: clientIp(request),
    });

    const updated = await ref.get();
    return ok(docToPlain<Expense>(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
