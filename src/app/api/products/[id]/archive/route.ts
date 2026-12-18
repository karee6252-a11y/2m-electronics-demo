import { FieldValue } from "@/lib/demo/fake-firestore";
import { z } from "zod";

import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { replaceProductInInventorySummarySafely } from "@/lib/server/inventory-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ archived: z.boolean() });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission(request, "products.archive");
    const { id } = await params;
    const { archived } = await parseBody(request, schema);

    const ref = col.products().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المنتج غير موجود.");

    const before = {
      quantity: Number(snapshot.get("quantity") ?? 0),
      wholesalePrice: Number(snapshot.get("wholesalePrice") ?? 0),
      costPrice: Number(snapshot.get("costPrice") ?? 0),
      salePrice: Number(snapshot.get("salePrice") ?? 0),
      minQuantity: Number(snapshot.get("minQuantity") ?? 0),
      archived: Boolean(snapshot.get("archived")),
    };

    await ref.set({ archived, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

    await replaceProductInInventorySummarySafely(before, { ...before, archived });

    await writeAudit({
      user,
      action: archived ? "أرشفة منتج" : "إلغاء أرشفة منتج",
      entityType: "منتج",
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
