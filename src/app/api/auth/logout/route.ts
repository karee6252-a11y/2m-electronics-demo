import { requireUser } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { clientIp, handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    await writeAudit({
      user,
      action: "تسجيل الخروج",
      entityType: "مستخدم",
      entityId: user.uid,
      entityLabel: user.name,
      ip: clientIp(request),
    });
    return ok({ done: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
