import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Device, Repair } from "@/lib/types";
import { deviceUpdateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms } from "@/lib/server/search-index";
import { applyLiveCustomerFields } from "@/lib/server/sync-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission(request, "devices.view");
    const { id } = await params;
    const snapshot = await col.devices().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "الجهاز غير موجود.");

    const repairs = await col.repairs().where("deviceId", "==", id).orderBy("receivedAt", "desc").limit(20).get();

    const [device, liveRepairs] = await Promise.all([
      applyLiveCustomerFields([docToPlain<Device>(snapshot)]).then((items) => items[0]),
      applyLiveCustomerFields(repairs.docs.map((doc) => docToPlain<Repair>(doc))),
    ]);

    return ok({
      device,
      repairs: liveRepairs,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "devices.update");
    const { id } = await params;
    const input = await parseBody(request, deviceUpdateSchema);

    const ref = col.devices().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "الجهاز غير موجود.");

    const current = docToPlain<Device>(snapshot);
    const next = { ...current, ...input };

    await ref.set(
      pruneUndefined({
        ...input,
        updatedAt: FieldValue.serverTimestamp(),
        searchTerms: buildSearchTerms([
          current.code,
          next.deviceType,
          next.brand,
          next.model,
          next.serial,
          next.imei,
          current.customerName,
          current.customerPhone,
        ]),
      }),
      { merge: true },
    );

    const changes = diffFields(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      ["deviceType", "brand", "model", "serial", "imei", "color", "accessories", "notes", "description"],
    );

    await writeAudit({
      user,
      action: "تعديل جهاز",
      entityType: "جهاز",
      entityId: id,
      entityLabel: current.code,
      before: changes.before,
      after: changes.after,
      ip: clientIp(request),
    });

    const updated = await ref.get();
    return ok(docToPlain<Device>(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
