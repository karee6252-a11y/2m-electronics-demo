import { z } from "zod";

import { invoiceSettingsSchema, printingSettingsSchema, shopSettingsSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { getAllSettings, saveSettings } from "@/lib/server/settings";
import type { PrinterStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requirePermission(request, "settings.view");
    const settings = await getAllSettings();
    const printers = await col.printers().get();
    const agent = await col.settings().doc("printer-agent").get();
    const availablePrinters = Array.isArray(agent.get("availablePrinters"))
      ? (agent.get("availablePrinters") as unknown[]).map((item) => String(item)).filter(Boolean)
      : [];

    // موظف المبيعات يرى بيانات المحل فقط لاستخدامها في الطباعة والعرض
    if (user.role !== "admin") {
      return ok({ shop: settings.shop, invoice: null, printing: null, printers: [], availablePrinters: [] });
    }

    return ok({
      ...settings,
      printers: printers.docs.map((doc) => docToPlain<PrinterStatus>(doc)),
      availablePrinters,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

const bodySchema = z.discriminatedUnion("section", [
  z.object({ section: z.literal("shop"), data: shopSettingsSchema }),
  z.object({ section: z.literal("invoice"), data: invoiceSettingsSchema }),
  z.object({ section: z.literal("printing"), data: printingSettingsSchema }),
]);

const SECTION_LABEL = {
  shop: "بيانات المحل",
  invoice: "إعدادات الفواتير",
  printing: "إعدادات الطباعة",
} as const;

export async function PATCH(request: Request) {
  try {
    const user = await requirePermission(request, "settings.manage");
    const input = await parseBody(request, bodySchema);

    const before = await getAllSettings();
    await saveSettings(input.section, input.data);

    await writeAudit({
      user,
      action: "تعديل إعدادات النظام",
      entityType: "إعدادات",
      entityId: input.section,
      entityLabel: SECTION_LABEL[input.section],
      before: before[input.section] as unknown as Record<string, unknown>,
      after: input.data as unknown as Record<string, unknown>,
      ip: clientIp(request),
    });

    const settings = await getAllSettings();
    return ok(settings);
  } catch (error) {
    return handleRouteError(error);
  }
}
