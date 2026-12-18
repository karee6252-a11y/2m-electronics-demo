import { FieldValue } from "@/lib/demo/fake-firestore";
import { z } from "zod";

import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ archived: z.boolean() });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "customers.archive");
    const { id } = await params;
    const { archived } = await parseBody(request, schema);

    const ref = col.customers().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");

    // الأرشفة بدل الحذف النهائي حفاظًا على تاريخ التعاملات
    await ref.set({ archived, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

    await writeAudit({
      user,
      action: archived ? "أرشفة عميل" : "إلغاء أرشفة عميل",
      entityType: "عميل",
      entityId: id,
      entityLabel: String(snapshot.get("name") ?? ""),
      before: { archived: !archived },
      after: { archived },
      ip: clientIp(request),
    });

    return ok({ archived });
  } catch (error) {
    return handleRouteError(error);
  }
}
