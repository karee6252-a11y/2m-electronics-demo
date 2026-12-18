import { adminAuth } from "@/lib/firebase/admin";
import { userPasswordSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col } from "@/lib/server/collections";
import { AppError, clientIp, handleRouteError, ok, parseBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** إعادة تعيين كلمة مرور مستخدم بواسطة المدير. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePermission(request, "users.manage");
    const { id } = await params;
    const input = await parseBody(request, userPasswordSchema);

    const snapshot = await col.users().doc(id).get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "المستخدم غير موجود.");

    await adminAuth().updateUser(id, { password: input.password });
    await adminAuth().revokeRefreshTokens(id);

    await writeAudit({
      user: admin,
      action: "إعادة تعيين كلمة المرور",
      entityType: "مستخدم",
      entityId: id,
      entityLabel: String(snapshot.get("name") ?? ""),
      ip: clientIp(request),
    });

    return ok({ done: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
