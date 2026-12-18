import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import type { PrintJob } from "@/lib/types";
import { requireAgent } from "@/lib/server/agent-auth";
import { col, docToPlain } from "@/lib/server/collections";
import { handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BATCH = 5;
/** المهمة التي تبقى "قيد الطباعة" أكثر من هذه المدة تُعاد إلى الانتظار. */
const STUCK_AFTER_MS = 90 * 1000;

/** يسحب برنامج الطباعة المحلي المهام المنتظرة ويحجزها لنفسه. */
async function claimJobs(request: Request) {
  requireAgent(request);

  // إعادة المهام المعلّقة
  const stuck = await col
    .printJobs()
    .where("status", "==", "قيد الطباعة")
    .orderBy("updatedAt", "asc")
    .limit(10)
    .get();
  const threshold = Date.now() - STUCK_AFTER_MS;
  const resetBatch = col.printJobs().firestore.batch();
  let resets = 0;
  for (const doc of stuck.docs) {
    const updatedAt = doc.get("updatedAt");
    const time = updatedAt && typeof updatedAt.toDate === "function" ? updatedAt.toDate().getTime() : 0;
    if (time && time < threshold) {
      resetBatch.set(doc.ref, { status: "في الانتظار", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      resets += 1;
    }
  }
  if (resets > 0) await resetBatch.commit();

  const pending = await col
    .printJobs()
    .where("status", "==", "في الانتظار")
    .orderBy("createdAt", "asc")
    .limit(MAX_BATCH)
    .get();

  const claimed: PrintJob[] = [];

  for (const doc of pending.docs) {
    const job = await db().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(doc.ref);
      if (!snapshot.exists || snapshot.get("status") !== "في الانتظار") return null;
      transaction.set(
        doc.ref,
        {
          status: "قيد الطباعة",
          attempts: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return docToPlain<PrintJob>(snapshot);
    });
    if (job) claimed.push(job);
  }

  return ok({ jobs: claimed });
}

export async function GET(request: Request) {
  try {
    return await claimJobs(request);
  } catch (error) {
    return handleRouteError(error);
  }
}

/** توافق مع برنامج الطباعة 1.5.x الذي يسحب المهام بـ POST بدل GET. */
export async function POST(request: Request) {
  try {
    return await claimJobs(request);
  } catch (error) {
    return handleRouteError(error);
  }
}
