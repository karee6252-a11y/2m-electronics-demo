import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Customer } from "@/lib/types";
import { customerUpdateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms, normalizePhone } from "@/lib/server/search-index";
import { syncCustomerRelatedRecords } from "@/lib/server/sync-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission(request, "customers.view");
    const { id } = await params;
    const snapshot = await col.customers().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");
    return ok(docToPlain<Customer>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requirePermission(request, "customers.update");
    const { id } = await params;
    const input = await parseBody(request, customerUpdateSchema);

    const ref = col.customers().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");

    const current = docToPlain<Customer & { phoneKey?: string }>(snapshot);

    if (input.phone) {
      const phoneKey = normalizePhone(input.phone);
      if (phoneKey !== current.phoneKey) {
        const duplicate = await col
          .customers()
          .where("phoneKey", "==", phoneKey)
          .where("archived", "==", false)
          .limit(2)
          .get();
        if (duplicate.docs.some((doc) => doc.id !== id)) {
          throw new AppError("CONFLICT", "يوجد عميل آخر مسجّل بنفس رقم الهاتف.");
        }
      }
    }

    const next = { ...current, ...input };
    const update = pruneUndefined({
      name: input.name,
      phone: input.phone,
      phoneKey: input.phone ? normalizePhone(input.phone) : undefined,
      phone2: input.phone2,
      email: input.email,
      address: input.address,
      notes: input.notes,
      updatedAt: FieldValue.serverTimestamp(),
      searchTerms: buildSearchTerms([next.name, next.phone, next.phone2, current.code, next.email]),
    });

    await ref.set(update, { merge: true });

    await syncCustomerRelatedRecords(id, {
      name: String(next.name ?? current.name ?? ""),
      phone: String(next.phone ?? current.phone ?? ""),
    });

    const changes = diffFields(current as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, [
      "name",
      "phone",
      "phone2",
      "email",
      "address",
      "notes",
    ]);

    await writeAudit({
      user,
      action: "تعديل عميل",
      entityType: "عميل",
      entityId: id,
      entityLabel: next.name,
      before: changes.before,
      after: changes.after,
      ip: clientIp(request),
    });

    if (user.role !== "admin" && Object.keys(changes.after).length > 0) {
      await notify({
        kind: "تعديل",
        title: "تم تعديل بيانات عميل",
        body: `قام ${user.name} بتعديل بيانات العميل ${next.name}.`,
        link: `/customers/${id}`,
        targetRole: "admin",
        actorUid: user.uid,
        actorName: user.name,
      });
    }

    const updated = await ref.get();
    return ok(docToPlain<Customer>(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
