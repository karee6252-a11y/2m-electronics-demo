import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Supplier } from "@/lib/types";
import { supplierUpdateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms } from "@/lib/server/search-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission(request, "suppliers.view");
    const { id } = await params;
    const snapshot = await col.suppliers().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المورد غير موجود.");

    const products = await col.products().where("supplierId", "==", id).limit(50).get();
    return ok({
      supplier: docToPlain<Supplier>(snapshot),
      products: products.docs.map((doc) => ({
        id: doc.id,
        name: String(doc.get("name") ?? ""),
        code: String(doc.get("code") ?? ""),
        quantity: Number(doc.get("quantity") ?? 0),
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "suppliers.manage");
    const { id } = await params;
    const input = await parseBody(request, supplierUpdateSchema);

    const ref = col.suppliers().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المورد غير موجود.");

    const current = docToPlain<Supplier>(snapshot);
    const next = { ...current, ...input };
    const remaining = Math.max(0, (next.totalPurchases ?? 0) - (next.paid ?? 0));

    await ref.set(
      pruneUndefined({
        ...input,
        remaining,
        updatedAt: FieldValue.serverTimestamp(),
        searchTerms: buildSearchTerms([next.name, next.phone, next.phone2, next.email]),
      }),
      { merge: true },
    );

    const changes = diffFields(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      ["name", "phone", "phone2", "email", "address", "totalPurchases", "paid"],
    );

    await writeAudit({
      user,
      action: "تعديل مورد",
      entityType: "مورد",
      entityId: id,
      entityLabel: next.name,
      before: changes.before,
      after: changes.after,
      ip: clientIp(request),
    });

    const updated = await ref.get();
    return ok(docToPlain<Supplier>(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
