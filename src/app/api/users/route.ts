import { FieldValue } from "@/lib/demo/fake-firestore";

import { adminAuth } from "@/lib/firebase/admin";
import type { AppUser } from "@/lib/types";
import { userCreateSchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, clientIp, created, handleRouteError, ok, parseBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "users.manage");
    const snapshot = await col.users().orderBy("createdAt", "desc").limit(100).get();
    return ok({
      items: snapshot.docs.map((doc) => {
        const user = docToPlain<AppUser>(doc);
        return { ...user, id: doc.id };
      }),
      nextCursor: null,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** إنشاء المستخدمين متاح للمدير فقط؛ لا يوجد تسجيل ذاتي في النظام. */
export async function POST(request: Request) {
  try {
    const admin = await requirePermission(request, "users.manage");
    const input = await parseBody(request, userCreateSchema);

    let uid: string;
    try {
      const record = await adminAuth().createUser({
        email: input.email,
        password: input.password,
        displayName: input.name,
        emailVerified: false,
        disabled: false,
      });
      uid = record.uid;
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
      if (code.includes("email-already-exists")) {
        throw new AppError("CONFLICT", "هذا البريد الإلكتروني مستخدم بالفعل.");
      }
      if (code.includes("invalid-password")) {
        throw new AppError("VALIDATION", "كلمة المرور ضعيفة، يجب ألا تقل عن ٨ أحرف.");
      }
      throw new AppError("SERVER", "تعذّر إنشاء المستخدم، يرجى المحاولة مرة أخرى.");
    }

    await adminAuth().setCustomUserClaims(uid, { role: input.role });

    const now = FieldValue.serverTimestamp();
    await col.users().doc(uid).set({
      name: input.name,
      email: input.email,
      phone: input.phone ?? "",
      role: input.role,
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: admin.uid,
    });

    await writeAudit({
      user: admin,
      action: "إضافة مستخدم",
      entityType: "مستخدم",
      entityId: uid,
      entityLabel: input.name,
      after: { name: input.name, email: input.email, role: input.role },
      ip: clientIp(request),
    });

    const snapshot = await col.users().doc(uid).get();
    return created(docToPlain<AppUser>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}
