import { FieldValue } from "@/lib/demo/fake-firestore";

import { requireUser } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col } from "@/lib/server/collections";
import { clientIp, handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LOGIN_LOG_WINDOW_MS = 8 * 60 * 60 * 1000;

async function recordLogin(user: Awaited<ReturnType<typeof requireUser>>, request: Request) {
  const ref = col.users().doc(user.uid);
  const snapshot = await ref.get();
  const lastLogin = snapshot.get("lastLoginAt");
  const lastLoginMs =
    lastLogin && typeof lastLogin.toDate === "function" ? lastLogin.toDate().getTime() : 0;

  if (Date.now() - lastLoginMs > LOGIN_LOG_WINDOW_MS) {
    await ref.set({ lastLoginAt: FieldValue.serverTimestamp() }, { merge: true });
    await writeAudit({
      user,
      action: "تسجيل الدخول",
      entityType: "مستخدم",
      entityId: user.uid,
      entityLabel: user.name,
      ip: clientIp(request),
    });
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    void recordLogin(user, request).catch((error) => {
      console.error("[تعذّر تحديث وقت آخر دخول]", error instanceof Error ? error.message : error);
    });
    return ok(user);
  } catch (error) {
    return handleRouteError(error);
  }
}
