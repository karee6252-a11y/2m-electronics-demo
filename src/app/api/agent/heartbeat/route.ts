import { FieldValue } from "@/lib/demo/fake-firestore";
import { z } from "zod";

import { requireAgent } from "@/lib/server/agent-auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseBody } from "@/lib/server/http";
import { getPrintingSettings, getShopSettings } from "@/lib/server/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  agentVersion: z.string().trim().max(20).optional(),
  hostName: z.string().trim().max(80).optional(),
  printers: z
    .array(
      z.object({
        key: z.enum(["receipt", "label"]),
        name: z.string().trim().max(150),
        connected: z.boolean(),
        lastError: z.string().trim().max(300).optional(),
      }),
    )
    .max(10),
  availablePrinters: z.array(z.string().trim().max(150)).max(50).default([]),
});

/** نبضة دورية من برنامج الطباعة المحلي: يرسل حالة الطابعات ويستقبل الإعدادات. */
export async function POST(request: Request) {
  try {
    requireAgent(request);
    const input = await parseBody(request, schema);

    const batch = col.printers().firestore.batch();
    for (const printer of input.printers) {
      batch.set(
        col.printers().doc(printer.key),
        {
          key: printer.key,
          name: printer.name,
          connected: printer.connected,
          lastError: printer.lastError ?? "",
          lastSeenAt: FieldValue.serverTimestamp(),
          hostName: input.hostName ?? "",
          agentVersion: input.agentVersion ?? "",
        },
        { merge: true },
      );
    }
    batch.set(
      col.settings().doc("printer-agent"),
      {
        lastSeenAt: FieldValue.serverTimestamp(),
        hostName: input.hostName ?? "",
        agentVersion: input.agentVersion ?? "",
        availablePrinters: input.availablePrinters,
      },
      { merge: true },
    );
    await batch.commit();

    const [printing, shop] = await Promise.all([getPrintingSettings(), getShopSettings()]);
    return ok({ printing, shopName: shop.shopName });
  } catch (error) {
    return handleRouteError(error);
  }
}
