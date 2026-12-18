import { FieldValue } from "@/lib/demo/fake-firestore";

import { requirePermission } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { AppError, handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission(request, "printing.queue.retry");
    const { id } = await params;

    const ref = col.printJobs().doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw new AppError("NOT_FOUND", "مهمة الطباعة غير موجودة.");
    if (snapshot.get("status") === "قيد الطباعة") {
      throw new AppError("CONFLICT", "المهمة قيد الطباعة حاليًا.");
    }

    await ref.set(
      { status: "في الانتظار", attempts: 0, error: "", updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    return ok({ status: "في الانتظار" });
  } catch (error) {
    return handleRouteError(error);
  }
}
