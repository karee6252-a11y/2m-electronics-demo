import { FieldValue } from "@/lib/demo/fake-firestore";
import { z } from "zod";

import { requirePermission } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseBody } from "@/lib/server/http";
import { listNotificationDocs } from "@/lib/server/notifications";
import { incrementUnread, setUnreadCount } from "@/lib/server/unread-counter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  ids: z.array(z.string().trim().min(1)).max(80).optional(),
  all: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "notifications.view");
    const input = await parseBody(request, schema);

    if (input.all) {
      const snapshot = await listNotificationDocs(user.role, 80);
      const ids = snapshot.map((doc) => doc.id);
      if (ids.length > 0) {
        const batch = col.notifications().firestore.batch();
        for (const id of ids) {
          batch.set(col.notifications().doc(id), { readBy: FieldValue.arrayUnion(user.uid) }, { merge: true });
        }
        await batch.commit();
      }
      await setUnreadCount(user.uid, 0, "mark-all");
      return ok({ updated: ids.length });
    }

    const ids = input.ids ?? [];
    if (ids.length === 0) return ok({ updated: 0 });

    const snapshots = await Promise.all(ids.map((id) => col.notifications().doc(id).get()));
    let newlyRead = 0;
    const batch = col.notifications().firestore.batch();
    for (const snapshot of snapshots) {
      if (!snapshot.exists) continue;
      const readBy = (snapshot.get("readBy") ?? []) as string[];
      if (!readBy.includes(user.uid)) newlyRead += 1;
      batch.set(snapshot.ref, { readBy: FieldValue.arrayUnion(user.uid) }, { merge: true });
    }
    await batch.commit();
    if (newlyRead > 0) {
      await incrementUnread(user.uid, -newlyRead);
    }

    return ok({ updated: newlyRead });
  } catch (error) {
    return handleRouteError(error);
  }
}
