import { FieldValue } from "@/lib/demo/fake-firestore";
import { createHash } from "node:crypto";
import { z } from "zod";

import { requireAdmin } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  token: z.string().trim().min(20).max(4096),
  userAgent: z.string().trim().max(250).optional(),
});

/** تسجيل رمز جهاز المستخدم لاستقبال إشعارات الهاتف. */
export async function POST(request: Request) {
  try {
    const user = await requireAdmin(request);
    const input = await parseBody(request, schema);

    const docId = createHash("sha256").update(input.token).digest("hex").slice(0, 40);
    await col.pushTokens().doc(docId).set(
      {
        token: input.token,
        uid: user.uid,
        role: user.role,
        userName: user.name,
        userAgent: input.userAgent ?? "",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    return ok({ registered: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
