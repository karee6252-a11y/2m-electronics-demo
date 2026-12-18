import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Product } from "@/lib/types";
import { listQuerySchema, productSchema } from "@/lib/validation";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { nextSimpleCode } from "@/lib/server/counters";
import { AppError, clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { replaceProductInInventorySummarySafely } from "@/lib/server/inventory-summary";
import { paginate } from "@/lib/server/query";
import { pruneUndefined, sanitizeProduct, sanitizeProducts } from "@/lib/server/sanitize";
import { buildSearchTerms, searchKey } from "@/lib/server/search-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requirePermission(request, "products.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.products().where("archived", "==", query.archived === "1");
    if (query.q && query.q.length >= 2) {
      base = base.where("searchTerms", "array-contains", searchKey(query.q));
    }
    base = base.orderBy("name");

    const result = await paginate<Product>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.products(),
    });

    // تصفية المنتجات منخفضة المخزون بعد الجلب لتجنّب فهرس مركّب غير ضروري
    const items =
      query.lowStock === "1"
        ? result.items.filter((product) => product.minQuantity > 0 && product.quantity <= product.minQuantity)
        : result.items;

    return ok({ ...result, items: sanitizeProducts(items, user) });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "products.create");
    const input = await parseBody(request, productSchema);
    const currentUser = await requireUser(request);

    if (input.barcode) {
      const duplicate = await col.products().where("barcode", "==", input.barcode).limit(1).get();
      if (!duplicate.empty) throw new AppError("CONFLICT", "يوجد منتج آخر بنفس الباركود.");
    }

    let supplierName: string | undefined;
    if (input.supplierId) {
      const supplier = await col.suppliers().doc(input.supplierId).get();
      if (!supplier.exists) throw new AppError("NOT_FOUND", "المورد غير موجود.");
      supplierName = String(supplier.get("name") ?? "");
    }

    const code = await nextSimpleCode("product", "م-");
    const now = FieldValue.serverTimestamp();

    const ref = await col.products().add(
      pruneUndefined({
        code,
        barcode: input.barcode,
        name: input.name,
        category: input.category,
        brand: input.brand,
        model: input.model,
        description: input.description,
        unit: input.unit,
        quantity: input.quantity,
        minQuantity: input.minQuantity,
        costPrice: input.costPrice,
        wholesalePrice: input.wholesalePrice,
        salePrice: input.salePrice,
        supplierId: input.supplierId,
        supplierName,
        location: input.location,
        notes: input.notes,
        archived: false,
        createdAt: now,
        updatedAt: now,
        createdByName: user.name,
        searchTerms: buildSearchTerms([
          code,
          input.barcode,
          input.name,
          input.category,
          input.brand,
          input.model,
        ]),
      }),
    );

    if (input.quantity > 0) {
      await col.stockMovements().add({
        productId: ref.id,
        productName: input.name,
        productCode: code,
        type: "إضافة للمخزون",
        quantity: input.quantity,
        quantityBefore: 0,
        quantityAfter: input.quantity,
        reason: "رصيد افتتاحي عند إضافة المنتج",
        refType: "يدوي",
        byUid: user.uid,
        byName: user.name,
        at: now,
      });
    }

    await writeAudit({
      user,
      action: "إضافة منتج",
      entityType: "منتج",
      entityId: ref.id,
      entityLabel: input.name,
      after: { name: input.name, salePrice: input.salePrice, quantity: input.quantity },
      ip: clientIp(request),
    });

    const snapshot = await ref.get();
    const product = docToPlain<Product>(snapshot);
    await replaceProductInInventorySummarySafely(null, product);
    return created(sanitizeProduct(product, currentUser));
  } catch (error) {
    return handleRouteError(error);
  }
}
