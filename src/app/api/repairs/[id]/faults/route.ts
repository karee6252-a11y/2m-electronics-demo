import { randomUUID } from "node:crypto";

import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Repair } from "@/lib/types";
import { addFaultSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, created, handleRouteError, parseBody } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "repairs.updateDetails");
    const { id } = await params;
    const input = await parseBody(request, addFaultSchema);

    const ref = col.repairs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "عملية الصيانة غير موجودة.");

    const current = docToPlain<Repair>(snapshot);
    const fault = {
      id: randomUUID(),
      text: input.text,
      at: new Date().toISOString(),
      byName: user.name,
    };

    await ref.set(
      {
        additionalFaults: FieldValue.arrayUnion(fault),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    await col.repairTimeline(id).add({
      fromStatus: current.status,
      toStatus: current.status,
      byUid: user.uid,
      byName: user.name,
      at: FieldValue.serverTimestamp(),
      note: `إضافة عطل: ${input.text}`,
    });

    await writeAudit({
      user,
      action: "إضافة عطل",
      entityType: "صيانة",
      entityId: id,
      entityLabel: current.number,
      after: { fault: input.text },
      ip: clientIp(request),
    });

    if (user.role !== "admin") {
      await notify({
        kind: "صيانة",
        title: "تمت إضافة عطل",
        body: `قام ${user.name} بإضافة عطل على العملية ${current.number}.`,
        link: `/repairs/${id}`,
        targetRole: "admin",
        actorUid: user.uid,
        actorName: user.name,
      });
    }

    return created({ fault });
  } catch (error) {
    return handleRouteError(error);
  }
}
