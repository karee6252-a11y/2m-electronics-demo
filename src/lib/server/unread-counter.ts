import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import { db } from "@/lib/firebase/admin";
import { applyUnreadDelta } from "@/lib/unread-math";
import type { UserRole } from "@/lib/types";

import { col } from "./collections";

export async function readUnreadCount(uid: string): Promise<number | null> {
  const snapshot = await col.notificationState().doc(uid).get();
  if (!snapshot.exists) return null;
  return applyUnreadDelta(snapshot.get("unreadCount"), 0);
}

export async function incrementUnread(uid: string, delta: number): Promise<number> {
  const ref = col.notificationState().doc(uid);
  return db().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const next = applyUnreadDelta(snapshot.exists ? snapshot.get("unreadCount") : 0, delta);
    transaction.set(ref, { unreadCount: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
}

export async function setUnreadCount(uid: string, value: number, source?: string): Promise<void> {
  await col.notificationState().doc(uid).set(
    {
      unreadCount: applyUnreadDelta(value, 0),
      ...(source ? { source } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
}

export async function incrementUnreadForRoles(roles: UserRole[], delta = 1): Promise<void> {
  const unique = [...new Set(roles)];
  const snapshots = await Promise.all(
    unique.map(async (role) => {
      try {
        return await col.users().where("role", "==", role).where("active", "==", true).limit(30).get();
      } catch {
        try {
          return await col.users().where("role", "==", role).limit(30).get();
        } catch (error) {
          console.error("[إشعارات] تعذّر جلب مستخدمي الدور", role, error);
          return null;
        }
      }
    }),
  );

  const uids = new Set<string>();
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    for (const doc of snapshot.docs) uids.add(doc.id);
  }

  await Promise.all(
    [...uids].map((uid) =>
      incrementUnread(uid, delta).catch((error) => {
        console.error("[إشعارات] تعذّر تحديث العداد", uid, error);
      }),
    ),
  );
}
