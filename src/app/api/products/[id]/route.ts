import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Product, StockMovement } from "@/lib/types";
import { productUpdateSchema } from "@/lib/validation";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { replaceProductInInventorySummarySafely } from "@/lib/server/inventory-summary";
import { can } from "@/lib/permissions";
import { pruneUndefined, sanitizeProduct } from "@/lib/server/sanitize";
import { buildSearchTerms } from "@/lib/server/search-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "products.view");
    const { id } = await params;

    const snapshot = await col.products().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المنتج غير موجود.");

    const movements = can(user.role, "stock.view")
      ? await col.stockMovements().where("productId", "==", id).orderBy("at", "desc").limit(30).get()
      : null;

    return ok({
      product: sanitizeProduct(docToPlain<Product>(snapshot), user),
      movements: movements ? movements.docs.map((doc) => docToPlain<StockMovement>(doc)) : [],
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "products.update");
    const { id } = await params;
    const input = await parseBody(request, productUpdateSchema);

    const touchesCost = input.costPrice !== undefined || input.wholesalePrice !== undefined;
    if (touchesCost && !can(user.role, "products.editCost")) {
      throw new AppError("FORBIDDEN", "لا تملك صلاحية تعديل أسعار التكلفة أو الجملة.");
    }

    const ref = col.products().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المنتج غير موجود.");

    const current = docToPlain<Product>(snapshot);

    if (input.barcode && input.barcode !== current.barcode) {
      const duplicate = await col.products().where("barcode", "==", input.barcode).limit(2).get();
      if (duplicate.docs.some((doc) => doc.id !== id)) {
        throw new AppError("CONFLICT", "يوجد منتج آخر بنفس الباركود.");
      }
    }

    let supplierName = current.supplierName;
    if (input.supplierId && input.supplierId !== current.supplierId) {
      const supplier = await col.suppliers().doc(input.supplierId).get();
      if (!supplier.exists) throw new AppError("NOT_FOUND", "المورد غير موجود.");
      supplierName = String(supplier.get("name") ?? "");
    }

    const next = { ...current, ...input, supplierName };

    await ref.set(
      pruneUndefined({
        ...input,
        supplierName,
        updatedAt: FieldValue.serverTimestamp(),
        searchTerms: buildSearchTerms([
          current.code,
          next.barcode,
          next.name,
          next.category,
          next.brand,
          next.model,
        ]),
      }),
      { merge: true },
    );

    const changes = diffFields(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      ["name", "barcode", "category", "brand", "model", "unit", "minQuantity", "salePrice", "costPrice", "wholesalePrice", "location", "supplierId"],
    );

    await writeAudit({
      user,
      action: changes.after.salePrice || changes.after.costPrice || changes.after.wholesalePrice ? "تعديل سعر منتج" : "تعديل منتج",
      entityType: "منتج",
      entityId: id,
      entityLabel: current.name,
      before: changes.before,
      after: changes.after,
      ip: clientIp(request),
    });

    const currentUser = await requireUser(request);
    const updated = await ref.get();
    const product = docToPlain<Product>(updated);
    await replaceProductInInventorySummarySafely(current, product);
    return ok(sanitizeProduct(product, currentUser));
  } catch (error) {
    return handleRouteError(error);
  }
}
