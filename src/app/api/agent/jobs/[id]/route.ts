import { FieldValue } from "@/lib/demo/fake-firestore";
import { z } from "zod";

import { requireAgent } from "@/lib/server/agent-auth";
import { col } from "@/lib/server/collections";
import { AppError, handleRouteError, ok, parseBody } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 3;

const schema = z.object({
  status: z.enum(["تمت الطباعة", "فشلت الطباعة"]),
  error: z.string().trim().max(400).optional(),
});

/** تحديث حالة مهمة الطباعة من برنامج الطباعة المحلي. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireAgent(request);
    const { id } = await params;
    const input = await parseBody(request, schema);

    const ref = col.printJobs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "مهمة الطباعة غير موجودة.");

    const attempts = Number(snapshot.get("attempts") ?? 0);

    if (input.status === "تمت الطباعة") {
      await ref.set(
        {
          status: "تمت الطباعة",
          error: "",
          printedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return ok({ status: "تمت الطباعة" });
    }

    // إعادة المحاولة تلقائيًا حتى الحد الأقصى ثم اعتبار المهمة فاشلة
    const shouldRetry = attempts < MAX_ATTEMPTS;
    await ref.set(
      {
        status: shouldRetry ? "في الانتظار" : "فشلت الطباعة",
        error: input.error ?? "تعذّرت الطباعة.",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    if (!shouldRetry) {
      await notify({
        kind: "نظام",
        title: "فشلت عملية طباعة",
        body: `تعذّرت طباعة ${snapshot.get("type")} رقم ${snapshot.get("refNumber")}. يمكن إعادة المحاولة من قائمة الطباعة.`,
        link: "/print-queue",
        targetRole: "admin",
      });
    }

    return ok({ status: shouldRetry ? "في الانتظار" : "فشلت الطباعة" });
  } catch (error) {
    return handleRouteError(error);
  }
}
