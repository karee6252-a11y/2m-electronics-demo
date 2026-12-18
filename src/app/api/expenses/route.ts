import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Expense } from "@/lib/types";
import { expenseSchema, listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { bumpDailyStatsSafely } from "@/lib/server/daily-stats";
import { dateRange, paginate } from "@/lib/server/query";
import { pruneUndefined } from "@/lib/server/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "expenses.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.expenses().where("archived", "==", false);
    if (query.from || query.to) {
      const { start, end } = dateRange(query.from, query.to);
      base = base.where("at", ">=", start).where("at", "<=", end);
    }
    base = base.orderBy("at", "desc");

    const result = await paginate<Expense>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.expenses(),
    });
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "expenses.manage");
    const input = await parseBody(request, expenseSchema);

    const ref = await col.expenses().add(
      pruneUndefined({
        title: input.title,
        category: input.category,
        amount: input.amount,
        notes: input.notes,
        byUid: user.uid,
        byName: user.name,
        at: input.at ? new Date(input.at) : FieldValue.serverTimestamp(),
        archived: false,
      }),
    );

    await writeAudit({
      user,
      action: "تسجيل مصروف",
      entityType: "مصروف",
      entityId: ref.id,
      entityLabel: input.title,
      after: { amount: input.amount, category: input.category },
      ip: clientIp(request),
    });

    await bumpDailyStatsSafely({ expensesTotal: input.amount });

    const snapshot = await ref.get();
    return created(docToPlain<Expense>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}
