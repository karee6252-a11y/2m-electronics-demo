import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import type { Invoice, InvoiceItem } from "@/lib/types";
import { invoiceCreateSchema, listQuerySchema } from "@/lib/validation";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { nextSequentialNumber, readCounterInTransaction, writeCounterInTransaction } from "@/lib/server/counters";
import { bumpDailyStatsSafely } from "@/lib/server/daily-stats";
import { replaceProductInInventorySummarySafely } from "@/lib/server/inventory-summary";
import { AppError, clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { buildInvoiceDocument } from "@/lib/server/print-documents";
import { appUrl, enqueuePrintJobSafely } from "@/lib/server/print-queue";
import { paginate } from "@/lib/server/query";
import { pruneUndefined, sanitizeInvoice, sanitizeInvoices } from "@/lib/server/sanitize";
import { buildSearchTerms, searchKey } from "@/lib/server/search-index";
import { getInvoiceSettings, getShopSettings } from "@/lib/server/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requirePermission(request, "invoices.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.invoices();
    const searching = Boolean(query.q && query.q.length >= 2);
    if (searching) {
      base = base.where("searchTerms", "array-contains", searchKey(query.q!));
    } else {
      if (query.status) base = base.where("status", "==", query.status);
      if (query.customerId) base = base.where("customerId", "==", query.customerId);
    }
    base = base.orderBy("createdAt", "desc");

    const result = await paginate<Invoice>(base, {
      limit: searching ? Math.max(query.limit, 40) : query.limit,
      cursor: searching ? undefined : query.cursor,
      collection: col.invoices(),
    });
    const archived = query.archived === "1";
    let items = result.items.filter((item) => Boolean(item.archived) === archived);
    if (searching) {
      if (query.status) items = items.filter((item) => item.status === query.status);
      if (query.customerId) items = items.filter((item) => item.customerId === query.customerId);
    }

    return ok({
      items: sanitizeInvoices(items.slice(0, query.limit), user),
      nextCursor: searching ? null : result.nextCursor,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "invoices.create");
    const input = await parseBody(request, invoiceCreateSchema);
    const invoiceSettings = await getInvoiceSettings();

    // الخدمات لا تخصم من المخزون؛ منع تكرار المنتج يسري على أصناف المخزن فقط.
    const productLines = input.items.filter((item) => item.type === "product");
    const uniqueIds = new Set(productLines.map((item) => item.productId));
    if (uniqueIds.size !== productLines.length) {
      throw new AppError("VALIDATION", "لا يمكن تكرار نفس المنتج أكثر من مرة في الفاتورة.");
    }

    let customerName = input.customerName ?? "";
    let customerPhone = input.customerPhone;
    if (input.customerId) {
      const snapshot = await col.customers().doc(input.customerId).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");
      customerName = String(snapshot.get("name") ?? "");
      customerPhone = String(snapshot.get("phone") ?? "");
    }

    const year = new Date().getFullYear();
    const invoiceRef = col.invoices().doc();

    const outcome = await db().runTransaction(async (transaction) => {
      /* -------------------- كل القراءات أولًا -------------------- */
      const productRefs = productLines.map((item) => col.products().doc(item.productId!));
      const productSnapshots = productRefs.length ? await transaction.getAll(...productRefs) : [];
      const productsById = new Map(productSnapshots.map((snapshot) => [snapshot.id, snapshot]));
      const counter = await readCounterInTransaction(transaction, {
        scope: "invoice",
        year,
        startAt: invoiceSettings.invoiceStartNumber,
      });

      /* -------------------- التحقق والحسابات -------------------- */
      const items: InvoiceItem[] = [];
      let subtotal = 0;
      let totalCost = 0;

      for (const line of input.items) {
        const lineDiscount = line.discount ?? 0;
        const lineTotal = line.quantity * line.unitPrice - lineDiscount;
        if (lineTotal < 0) throw new AppError("VALIDATION", "الخصم أكبر من قيمة الصنف.");

        if (line.type === "service") {
          subtotal += line.quantity * line.unitPrice;
          items.push({
            type: "service",
            code: "خدمة",
            name: line.name!,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discount: lineDiscount,
            total: lineTotal,
            unitCost: 0,
          });
          continue;
        }

        const snapshot = productsById.get(line.productId!);
        if (!snapshot) throw new AppError("NOT_FOUND", "أحد المنتجات المختارة غير موجود.");
        if (!snapshot.exists) {
          throw new AppError("NOT_FOUND", "أحد المنتجات المختارة غير موجود.");
        }
        if (snapshot.get("archived") === true) {
          throw new AppError("VALIDATION", `المنتج "${snapshot.get("name")}" مؤرشف ولا يمكن بيعه.`);
        }
        const available = Number(snapshot.get("quantity") ?? 0);
        if (line.quantity > available) {
          throw new AppError(
            "CONFLICT",
            `الكمية المطلوبة من "${snapshot.get("name")}" غير متوفرة. المتاح حاليًا: ${available}.`,
          );
        }
        const unitCost = Number(snapshot.get("costPrice") ?? 0);
        subtotal += line.quantity * line.unitPrice;
        totalCost += line.quantity * unitCost;

        items.push({
          productId: snapshot.id,
          code: String(snapshot.get("code") ?? ""),
          name: String(snapshot.get("name") ?? ""),
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discount: lineDiscount,
          total: lineTotal,
          unitCost,
        });
      }

      const itemsDiscount = items.reduce((sum, item) => sum + item.discount, 0);
      const invoiceDiscount = input.discount ?? 0;
      const total = subtotal - itemsDiscount - invoiceDiscount;
      if (total < 0) throw new AppError("VALIDATION", "إجمالي الخصم أكبر من قيمة الفاتورة.");

      const paid = input.amountPaid ?? 0;
      if (paid > total && !input.confirmOverpay) {
        throw new AppError(
          "CONFLICT",
          "المبلغ المدفوع أكبر من إجمالي الفاتورة. يرجى التأكيد إذا كنت ترغب في المتابعة.",
        );
      }
      const remaining = Math.max(0, total - paid);
      const number = nextSequentialNumber(counter.value, {
        scope: "invoice",
        year,
        prefix: invoiceSettings.invoicePrefix,
      });
      const barcode = `S${year}${String(counter.value).padStart(6, "0")}`;

      /* -------------------- الكتابات -------------------- */
      transaction.set(
        invoiceRef,
        pruneUndefined({
          number,
          barcode,
          sequence: counter.value,
          customerId: input.customerId,
          customerName: customerName || "عميل نقدي",
          customerPhone,
          items,
          subtotal,
          discount: itemsDiscount + invoiceDiscount,
          total,
          paid,
          remaining,
          totalCost,
          profit: total - totalCost,
          paymentMethod: input.paymentMethod,
          notes: input.notes,
          status: "مكتملة",
          archived: false,
          createdByUid: user.uid,
          createdByName: user.name,
          createdAt: FieldValue.serverTimestamp(),
          searchTerms: buildSearchTerms([
            number,
            barcode,
            customerName,
            customerPhone,
            ...items.map((item) => item.name),
          ]),
        }),
      );

      productSnapshots.forEach((snapshot, index) => {
        const line = productLines[index];
        const before = Number(snapshot.get("quantity") ?? 0);
        const after = before - line.quantity;
        transaction.set(
          productRefs[index],
          { quantity: after, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
        transaction.set(col.stockMovements().doc(), {
          productId: snapshot.id,
          productName: String(snapshot.get("name") ?? ""),
          productCode: String(snapshot.get("code") ?? ""),
          type: "بيع",
          quantity: line.quantity,
          quantityBefore: before,
          quantityAfter: after,
          reason: "بيع بفاتورة",
          refType: "فاتورة",
          refId: invoiceRef.id,
          refNumber: number,
          byUid: user.uid,
          byName: user.name,
          at: FieldValue.serverTimestamp(),
        });
      });

      if (paid > 0) {
        transaction.set(
          col.payments().doc(),
          pruneUndefined({
            refType: "فاتورة",
            refId: invoiceRef.id,
            refNumber: number,
            customerId: input.customerId,
            customerName: customerName || "عميل نقدي",
            amount: paid,
            method: input.paymentMethod,
            notes: "دفعة عند إنشاء الفاتورة",
            byUid: user.uid,
            byName: user.name,
            at: FieldValue.serverTimestamp(),
          }),
        );
      }

      if (input.customerId) {
        transaction.set(
          col.customers().doc(input.customerId),
          {
            invoicesCount: FieldValue.increment(1),
            totalSales: FieldValue.increment(total),
            totalDue: FieldValue.increment(remaining),
            lastActivityAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      writeCounterInTransaction(transaction, counter.ref, counter.value);

      return {
        number,
        total,
        totalCost,
        soldItems: productSnapshots.map((snapshot, index) => ({
          id: snapshot.id,
          beforeQty: Number(snapshot.get("quantity") ?? 0),
          afterQty: Number(snapshot.get("quantity") ?? 0) - productLines[index].quantity,
          wholesalePrice: Number(snapshot.get("wholesalePrice") ?? 0),
          costPrice: Number(snapshot.get("costPrice") ?? 0),
          salePrice: Number(snapshot.get("salePrice") ?? 0),
          min: Number(snapshot.get("minQuantity") ?? 0),
          archived: Boolean(snapshot.get("archived")),
          name: String(snapshot.get("name") ?? ""),
        })),
        lowStock: productSnapshots
          .map((snapshot, index) => {
            const after = Number(snapshot.get("quantity") ?? 0) - productLines[index].quantity;
            return {
              name: String(snapshot.get("name") ?? ""),
              id: snapshot.id,
              after,
              min: Number(snapshot.get("minQuantity") ?? 0),
            };
          })
          .filter((entry) => entry.min > 0 && entry.after <= entry.min),
      };
    });

    const snapshot = await invoiceRef.get();
    const invoice = docToPlain<Invoice>(snapshot);

    const shop = await getShopSettings();
    if (input.print) {
      await enqueuePrintJobSafely({
        type: "فاتورة",
        target: "receipt",
        refId: invoice.id,
        refNumber: invoice.number,
        user,
        document: buildInvoiceDocument({ invoice, shop, invoiceSettings, appUrl: appUrl() }),
      });
    }

    await writeAudit({
      user,
      action: "إنشاء فاتورة",
      entityType: "فاتورة",
      entityId: invoice.id,
      entityLabel: invoice.number,
      after: { number: invoice.number, total: outcome.total, customerName: invoice.customerName },
      ip: clientIp(request),
    });

    await notify({
      kind: "فاتورة",
      title: "تم إنشاء فاتورة",
      body: `قام ${user.name} بإنشاء فاتورة رقم ${invoice.number}.`,
      link: `/sales/${invoice.id}`,
      actorUid: user.uid,
      actorName: user.name,
    });

    await bumpDailyStatsSafely({
      salesTotal: outcome.total,
      salesCount: 1,
      salesCost: outcome.totalCost,
      byEmployee: { [user.name]: outcome.total },
      byPayment: { [input.paymentMethod]: outcome.total },
    });

    await Promise.all(
      outcome.soldItems.map((item) =>
        replaceProductInInventorySummarySafely(
          {
            quantity: item.beforeQty,
            wholesalePrice: item.wholesalePrice,
            costPrice: item.costPrice,
            salePrice: item.salePrice,
            minQuantity: item.min,
            archived: item.archived,
          },
          {
            quantity: item.afterQty,
            wholesalePrice: item.wholesalePrice,
            costPrice: item.costPrice,
            salePrice: item.salePrice,
            minQuantity: item.min,
            archived: item.archived,
          },
        ),
      ),
    );

    for (const product of outcome.lowStock) {
      await notify({
        kind: "مخزون",
        title: "تنبيه: مخزون المنتج منخفض.",
        body: `المنتج "${product.name}" — الكمية الحالية: ${product.after} — الحد الأدنى: ${product.min}.`,
        link: `/products/${product.id}`,
        targetRole: "admin",
        actorUid: user.uid,
        actorName: user.name,
      });
    }

    const currentUser = await requireUser(request);
    return created(sanitizeInvoice(invoice, currentUser));
  } catch (error) {
    return handleRouteError(error);
  }
}
