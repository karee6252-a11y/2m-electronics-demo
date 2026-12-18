import { z } from "zod";

import { isRepairDelivered, type Invoice, type Repair } from "@/lib/types";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, created, handleRouteError, parseBody } from "@/lib/server/http";
import {
  buildDeliveryReceiptDocument,
  buildDeviceLabelDocument,
  buildInvoiceDocument,
  buildRepairReceiptDocument,
} from "@/lib/server/print-documents";
import { appUrl, enqueuePrintJob } from "@/lib/server/print-queue";
import { getInvoiceSettings, getPrintingSettings, getShopSettings } from "@/lib/server/settings";
import { applyLiveCustomerFields } from "@/lib/server/sync-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  document: z.enum(["فاتورة", "إيصال استلام", "إيصال تسليم", "ملصق جهاز"], {
    message: "نوع المستند غير صحيح.",
  }),
  refId: z.string().trim().min(1, "رقم العملية مطلوب."),
  copies: z.number().int().min(1).max(5).default(1),
});

/**
 * إرسال مستند إلى قائمة انتظار الطباعة.
 * إعادة الطباعة لا تنشئ أي عملية جديدة، بل تعيد بناء المستند من البيانات المحفوظة.
 */
export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "printing.print");
    const input = await parseBody(request, schema);

    const [shop, invoiceSettings, printing] = await Promise.all([
      getShopSettings(),
      getInvoiceSettings(),
      getPrintingSettings(),
    ]);
    const base = appUrl();

    if (input.document === "فاتورة") {
      const snapshot = await col.invoices().doc(input.refId).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الفاتورة غير موجودة.");
      const invoice = docToPlain<Invoice>(snapshot);
      const jobId = await enqueuePrintJob({
        type: "فاتورة",
        target: "receipt",
        refId: invoice.id,
        refNumber: invoice.number,
        user,
        isReprint: true,
        copies: input.copies,
        document: buildInvoiceDocument({ invoice, shop, invoiceSettings, appUrl: base }),
      });
      await writeAudit({
        user,
        action: "إعادة طباعة فاتورة",
        entityType: "فاتورة",
        entityId: invoice.id,
        entityLabel: invoice.number,
        ip: clientIp(request),
      });
      return created({ jobId });
    }

    const snapshot = await col.repairs().doc(input.refId).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");
    const [repair] = await applyLiveCustomerFields([docToPlain<Repair>(snapshot)]);

    if (input.document === "إيصال تسليم" && !isRepairDelivered(repair.status)) {
      throw new AppError("VALIDATION", "لا يمكن طباعة إيصال التسليم قبل تسليم الجهاز.");
    }

    const document =
      input.document === "إيصال استلام"
        ? buildRepairReceiptDocument({ repair, shop, invoiceSettings, appUrl: base })
        : input.document === "إيصال تسليم"
          ? buildDeliveryReceiptDocument({ repair, shop, invoiceSettings, appUrl: base })
          : buildDeviceLabelDocument({ repair, shop, printing, appUrl: base });

    const jobId = await enqueuePrintJob({
      type: input.document,
      target: input.document === "ملصق جهاز" ? "label" : "receipt",
      refId: repair.id,
      refNumber: repair.number,
      user,
      isReprint: true,
      copies: input.copies,
      document,
    });

    await writeAudit({
      user,
      action: `إعادة طباعة ${input.document}`,
      entityType: "صيانة",
      entityId: repair.id,
      entityLabel: repair.number,
      ip: clientIp(request),
    });

    return created({ jobId });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** معاينة المستند داخل الواجهة قبل الطباعة أو للطباعة من المتصفح. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const url = new URL(request.url);
    const documentType = url.searchParams.get("document") ?? "";
    const refId = url.searchParams.get("refId") ?? "";
    const parsed = schema.safeParse({ document: documentType, refId, copies: 1 });
    if (!parsed.success) throw new AppError("VALIDATION", "بيانات المعاينة غير صحيحة.");

    const [shop, invoiceSettings, printing] = await Promise.all([
      getShopSettings(),
      getInvoiceSettings(),
      getPrintingSettings(),
    ]);
    const base = appUrl();

    if (parsed.data.document === "فاتورة") {
      const snapshot = await col.invoices().doc(refId).get();
      if (!snapshot.exists) throw new AppError("NOT_FOUND", "الفاتورة غير موجودة.");
      const invoice = docToPlain<Invoice>(snapshot);
      if (user.role !== "admin") {
        delete invoice.totalCost;
        delete invoice.profit;
        invoice.items = invoice.items.map(({ unitCost: _unitCost, ...item }) => item);
      }
      return Response.json({
        ok: true,
        data: { document: buildInvoiceDocument({ invoice, shop, invoiceSettings, appUrl: base }) },
      });
    }

    const snapshot = await col.repairs().doc(refId).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");
    const [repair] = await applyLiveCustomerFields([docToPlain<Repair>(snapshot)]);

    const document =
      parsed.data.document === "إيصال استلام"
        ? buildRepairReceiptDocument({ repair, shop, invoiceSettings, appUrl: base })
        : parsed.data.document === "إيصال تسليم"
          ? buildDeliveryReceiptDocument({ repair, shop, invoiceSettings, appUrl: base })
          : buildDeviceLabelDocument({ repair, shop, printing, appUrl: base });

    return Response.json({ ok: true, data: { document } });
  } catch (error) {
    return handleRouteError(error);
  }
}
