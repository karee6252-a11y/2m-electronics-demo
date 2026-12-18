import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import { adminMessaging } from "@/lib/firebase/admin";
import type { NotificationKind, UserRole } from "@/lib/types";

import { col, docToPlain } from "./collections";
import { pruneUndefined } from "./sanitize";
import { incrementUnreadForRoles } from "./unread-counter";

export interface NotifyInput {
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string;
  targetRole?: UserRole | "الجميع";
  actorUid?: string;
  actorName?: string;
  push?: boolean;
}

function targetsFor(input: NotifyInput): Array<UserRole> {
  const targets = new Set<UserRole>();
  if (!input.targetRole || input.targetRole === "الجميع") {
    targets.add("admin");
    targets.add("sales");
  } else {
    targets.add(input.targetRole);
  }
  // أي حركة من الحساب التاني لازم توصل للمدير حتى لو الإشعار كان عامًا
  targets.add("admin");
  return [...targets];
}

/**
 * ينشئ إشعارًا داخل النظام ويرسل إشعار هاتف للمدير.
 * لا يُرسل إشعار الهاتف لمن قام بالعملية نفسه.
 */
export async function notify(input: NotifyInput): Promise<void> {
  const payload = pruneUndefined({
    kind: input.kind,
    title: input.title,
    body: input.body,
    link: input.link,
    actorUid: input.actorUid,
    actorName: input.actorName,
    readBy: [] as string[],
    createdAt: FieldValue.serverTimestamp(),
  });

  const roles = targetsFor(input);

  try {
    await Promise.all(
      roles.map((targetRole) =>
        col.notifications().add({
          ...payload,
          targetRole,
        }),
      ),
    );
    await incrementUnreadForRoles(roles, 1).catch((error) => {
      console.error("[تعذّر تحديث عداد الإشعارات]", error);
    });
  } catch (error) {
    console.error("[تعذّر إنشاء الإشعار]", error);
  }

  if (input.push === false) return;
  await sendPush({
    title: input.title,
    body: input.body,
    link: input.link,
    targetRole: "admin",
    excludeUid: input.actorUid,
  });
}

function notificationMillis(doc: FirebaseFirestore.QueryDocumentSnapshot): number {
  const value = doc.get("createdAt");
  if (value && typeof value.toMillis === "function") return value.toMillis();
  const parsed = Date.parse(String(value ?? ""));
  return Number.isNaN(parsed) ? 0 : parsed;
}

async function queryByTargetRole(targetRole: string, limit: number) {
  try {
    return await col
      .notifications()
      .where("targetRole", "==", targetRole)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
  } catch {
    return await col.notifications().where("targetRole", "==", targetRole).limit(limit).get();
  }
}

/** يجلب إشعارات الدور بدون الاعتماد على استعلام in الذي قد يفشل بدون فهرس. */
export async function listNotificationDocs(role: UserRole, limit = 50) {
  const roles = role === "admin" ? ["admin", "الجميع"] : ["sales", "الجميع"];
  const snapshots = await Promise.all(roles.map((targetRole) => queryByTargetRole(targetRole, limit)));
  const byId = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (const snapshot of snapshots) {
    for (const doc of snapshot.docs) byId.set(doc.id, doc);
  }
  return [...byId.values()].sort((left, right) => notificationMillis(right) - notificationMillis(left)).slice(0, limit);
}

interface PushInput {
  title: string;
  body: string;
  link?: string;
  targetRole: UserRole | "الجميع";
  excludeUid?: string;
}

async function sendPush(input: PushInput): Promise<void> {
  try {
    let query: FirebaseFirestore.Query = col.pushTokens();
    if (input.targetRole !== "الجميع") {
      query = query.where("role", "==", input.targetRole);
    }
    const snapshot = await query.limit(400).get();
    const entries = snapshot.docs
      .map((doc) => docToPlain<{ id: string; token: string; uid: string }>(doc))
      .filter((entry) => entry.token && entry.uid !== input.excludeUid);

    if (entries.length === 0) return;

    const response = await adminMessaging().sendEachForMulticast({
      tokens: entries.map((entry) => entry.token),
      notification: { title: input.title, body: input.body },
      webpush: {
        notification: {
          title: input.title,
          body: input.body,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-96.png",
          dir: "rtl",
          lang: "ar",
        },
        fcmOptions: { link: input.link ?? "/" },
      },
      data: { link: input.link ?? "/" },
    });

    const stale: string[] = [];
    response.responses.forEach((result, index) => {
      if (!result.success) {
        const code = result.error?.code ?? "";
        if (code.includes("registration-token-not-registered") || code.includes("invalid-argument")) {
          stale.push(entries[index].id);
        }
      }
    });
    await Promise.all(stale.map((id) => col.pushTokens().doc(id).delete().catch(() => undefined)));
  } catch (error) {
    console.error("[تعذّر إرسال إشعار الهاتف]", error);
  }
}
