import type { PurchaseInvoice } from "@/lib/types";
import { listQuerySchema, purchaseCreateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { createPurchase } from "@/lib/server/purchases";
import { paginate } from "@/lib/server/query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "purchases.view");
    const query = parseQuery(request, listQuerySchema);

    if (query.supplierId) {
      // فلترة بالمورد بدون orderBy: ما تحتاجش فهرس مركّب، والترتيب يتعمل هنا.
      const snapshot = await col.purchases().where("supplierId", "==", query.supplierId).limit(200).get();
      const items = snapshot.docs
        .map((doc) => docToPlain<PurchaseInvoice>(doc))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, query.limit);
      return ok({ items, nextCursor: null });
    }

    const base: FirebaseFirestore.Query = col.purchases().orderBy("createdAt", "desc");

    const result = await paginate<PurchaseInvoice>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.purchases(),
    });
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

/** تسجيل فاتورة مشتريات متعددة الأصناف من مورد واحد. */
export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "purchases.create");
    const input = await parseBody(request, purchaseCreateSchema);

    const { purchase, duplicate } = await createPurchase(input, user);
    if (duplicate) return ok(purchase);

    await writeAudit({
      user,
      action: "إنشاء فاتورة مشتريات",
      entityType: "مشتريات",
      entityId: purchase.id,
      entityLabel: purchase.number,
      after: {
        number: purchase.number,
        supplierName: purchase.supplierName,
        itemsCount: purchase.itemsCount,
        total: purchase.total,
        paid: purchase.paid,
      },
      ip: clientIp(request),
    });

    await notify({
      kind: "مخزون",
      title: "تم تسجيل فاتورة مشتريات",
      body: `قام ${user.name} بتسجيل فاتورة مشتريات ${purchase.number} من ${purchase.supplierName} (${purchase.itemsCount} صنف).`,
      link: `/purchases/${purchase.id}`,
      targetRole: "admin",
      actorUid: user.uid,
      actorName: user.name,
    });

    return created(purchase);
  } catch (error) {
    return handleRouteError(error);
  }
}
