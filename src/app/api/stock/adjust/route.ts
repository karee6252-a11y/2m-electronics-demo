import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import { stockAdjustSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { replaceProductInInventorySummarySafely } from "@/lib/server/inventory-summary";
import { notify } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const INCREASING = new Set(["إضافة للمخزون", "مرتجع"]);
const DECREASING = new Set(["صرف من المخزون"]);

/** تعديل المخزون داخل معاملة لمنع تعارض العمليات المتزامنة. */
export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "stock.adjust");
    const input = await parseBody(request, stockAdjustSchema);

    if (input.type === "بيع") {
      throw new AppError("VALIDATION", "حركة البيع تُسجَّل تلقائيًا عند إنشاء الفاتورة.");
    }
    if (input.quantity <= 0 && input.type !== "جرد" && input.type !== "تعديل كمية") {
      throw new AppError("VALIDATION", "يجب إدخال كمية أكبر من صفر.");
    }

    const productRef = col.products().doc(input.productId);

    const result = await db().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(productRef);
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "المنتج غير موجود.");

      const before = Number(snapshot.get("quantity") ?? 0);
      let after = before;

      if (INCREASING.has(input.type)) after = before + input.quantity;
      else if (DECREASING.has(input.type)) after = before - input.quantity;
      else after = input.quantity; // جرد أو تعديل كمية: الكمية المدخلة هي الرصيد الجديد

      if (after < 0) {
        throw new AppError("CONFLICT", `الكمية غير كافية. المتاح حاليًا: ${before}.`);
      }

      transaction.set(productRef, { quantity: after, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      transaction.set(col.stockMovements().doc(), {
        productId: input.productId,
        productName: String(snapshot.get("name") ?? ""),
        productCode: String(snapshot.get("code") ?? ""),
        type: input.type,
        quantity: Math.abs(after - before) || input.quantity,
        quantityBefore: before,
        quantityAfter: after,
        reason: input.reason ?? "",
        refType: "يدوي",
        byUid: user.uid,
        byName: user.name,
        at: FieldValue.serverTimestamp(),
      });

      return {
        before,
        after,
        name: String(snapshot.get("name") ?? ""),
        min: Number(snapshot.get("minQuantity") ?? 0),
        wholesalePrice: Number(snapshot.get("wholesalePrice") ?? 0),
        costPrice: Number(snapshot.get("costPrice") ?? 0),
        salePrice: Number(snapshot.get("salePrice") ?? 0),
        archived: Boolean(snapshot.get("archived")),
      };
    });

    await replaceProductInInventorySummarySafely(
      {
        quantity: result.before,
        wholesalePrice: result.wholesalePrice,
        costPrice: result.costPrice,
        salePrice: result.salePrice,
        minQuantity: result.min,
        archived: result.archived,
      },
      {
        quantity: result.after,
        wholesalePrice: result.wholesalePrice,
        costPrice: result.costPrice,
        salePrice: result.salePrice,
        minQuantity: result.min,
        archived: result.archived,
      },
    );

    await writeAudit({
      user,
      action: "حركة مخزن",
      entityType: "منتج",
      entityId: input.productId,
      entityLabel: result.name,
      before: { quantity: result.before },
      after: { quantity: result.after, type: input.type, reason: input.reason },
      ip: clientIp(request),
    });

    if (result.min > 0 && result.after <= result.min) {
      await notify({
        kind: "مخزون",
        title: "تنبيه: مخزون المنتج منخفض.",
        body: `المنتج "${result.name}" — الكمية الحالية: ${result.after} — الحد الأدنى: ${result.min}.`,
        link: `/products/${input.productId}`,
        targetRole: "admin",
        actorUid: user.uid,
        actorName: user.name,
      });
    }

    return ok({ quantity: result.after });
  } catch (error) {
    return handleRouteError(error);
  }
}
