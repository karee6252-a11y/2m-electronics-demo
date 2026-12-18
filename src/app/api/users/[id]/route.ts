import { FieldValue } from "@/lib/demo/fake-firestore";

import { adminAuth } from "@/lib/firebase/admin";
import type { AppUser } from "@/lib/types";
import { userUpdateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { diffFields, writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { pruneUndefined } from "@/lib/server/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePermission(request, "users.manage");
    const { id } = await params;
    const input = await parseBody(request, userUpdateSchema);

    const ref = col.users().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المستخدم غير موجود.");

    const current = docToPlain<AppUser>(snapshot);

    // حماية إضافية: المدير لا يستطيع تعطيل حسابه أو تخفيض صلاحيته بنفسه
    if (id === admin.uid) {
      if (input.active === false) throw new AppError("VALIDATION", "لا يمكنك تعطيل حسابك الخاص.");
      if (input.role && input.role !== "admin") {
        throw new AppError("VALIDATION", "لا يمكنك تغيير صلاحية حسابك الخاص.");
      }
    }

    if (input.active === false || input.role) {
      const admins = await col.users().where("role", "==", "admin").where("active", "==", true).get();
      const willRemoveAdmin =
        current.role === "admin" && (input.active === false || (input.role && input.role !== "admin"));
      if (willRemoveAdmin && admins.size <= 1) {
        throw new AppError("VALIDATION", "يجب أن يبقى مدير واحد فعّال على الأقل في النظام.");
      }
    }

    await ref.set(
      pruneUndefined({ ...input, updatedAt: FieldValue.serverTimestamp() }),
      { merge: true },
    );

    if (input.role) await adminAuth().setCustomUserClaims(id, { role: input.role });
    if (input.active !== undefined) {
      await adminAuth().updateUser(id, { disabled: !input.active });
      if (!input.active) await adminAuth().revokeRefreshTokens(id);
    }
    if (input.name) await adminAuth().updateUser(id, { displayName: input.name });

    const next = { ...current, ...input };
    const changes = diffFields(
      current as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      ["name", "phone", "role", "active"],
    );

    await writeAudit({
      user: admin,
      action: input.role ? "تغيير صلاحية" : "تعديل مستخدم",
      entityType: "مستخدم",
      entityId: id,
      entityLabel: next.name ?? current.name,
      before: changes.before,
      after: changes.after,
      ip: clientIp(request),
    });

    const updated = await ref.get();
    return ok(docToPlain<AppUser>(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
