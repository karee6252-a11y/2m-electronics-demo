import { requireUser } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** حذف رموز جهاز المستخدم عند تسجيل الخروج حتى لا تصل الإشعارات لجهاز آخر. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const snapshot = await col.pushTokens().where("uid", "==", user.uid).limit(20).get();
    await Promise.all(snapshot.docs.map((doc) => doc.ref.delete().catch(() => undefined)));
    return ok({ removed: snapshot.size });
  } catch (error) {
    return handleRouteError(error);
  }
}
