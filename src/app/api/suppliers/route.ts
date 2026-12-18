import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Supplier } from "@/lib/types";
import { listQuerySchema, supplierSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { paginate } from "@/lib/server/query";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms, searchKey } from "@/lib/server/search-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "suppliers.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.suppliers().where("archived", "==", query.archived === "1");
    if (query.q && query.q.length >= 2) {
      base = base.where("searchTerms", "array-contains", searchKey(query.q));
    }
    base = base.orderBy("name");

    const result = await paginate<Supplier>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.suppliers(),
    });
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "suppliers.manage");
    const input = await parseBody(request, supplierSchema);
    const now = FieldValue.serverTimestamp();

    const ref = await col.suppliers().add(
      pruneUndefined({
        name: input.name,
        phone: input.phone,
        phone2: input.phone2,
        email: input.email,
        address: input.address,
        notes: input.notes,
        productsCount: 0,
        totalPurchases: input.totalPurchases ?? 0,
        paid: input.paid ?? 0,
        remaining: Math.max(0, (input.totalPurchases ?? 0) - (input.paid ?? 0)),
        archived: false,
        createdAt: now,
        updatedAt: now,
        searchTerms: buildSearchTerms([input.name, input.phone, input.phone2, input.email]),
      }),
    );

    await writeAudit({
      user,
      action: "إضافة مورد",
      entityType: "مورد",
      entityId: ref.id,
      entityLabel: input.name,
      after: { name: input.name, phone: input.phone },
      ip: clientIp(request),
    });

    const snapshot = await ref.get();
    return created(docToPlain<Supplier>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}
