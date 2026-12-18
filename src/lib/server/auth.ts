import "server-only";

import type { DecodedIdToken } from "firebase-admin/auth";

import { sessionFromVerifiedClaims } from "@/lib/auth-session";
import { adminAuth } from "@/lib/firebase/admin";
import { can, type Permission } from "@/lib/permissions";
import type { SessionUser, UserRole } from "@/lib/types";

import { col, docToPlain } from "./collections";
import { AppError } from "./http";

const sessionCache = new Map<string, { user: SessionUser; at: number }>();
const SESSION_CACHE_MS = 10 * 60 * 1000;

/**
 * يتحقق من رمز الدخول ويعيد بيانات المستخدم الحالية من قاعدة البيانات.
 * عند فشل قراءة Firestore يُستخدم دور الرمز فقط إن وُجد — دون افتراض admin.
 */
import { ensureDemoSeed } from "@/lib/demo/seed";

/** DEMO BUILD: every visitor is the demo admin; no token is needed. */
export async function requireUser(_request: Request): Promise<SessionUser> {
  await ensureDemoSeed();
  return { uid: "demo-admin", name: "مدير النظام (ديمو)", email: "demo@2m-demo.local", role: "admin", active: true };
}

export async function requireUserReal(request: Request): Promise<SessionUser> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new AppError("UNAUTHENTICATED");

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth().verifyIdToken(token);
  } catch {
    throw new AppError("UNAUTHENTICATED");
  }

  const cached = sessionCache.get(decoded.uid);
  if (cached && Date.now() - cached.at < SESSION_CACHE_MS) {
    return cached.user;
  }

  try {
    const snapshot = await col.users().doc(decoded.uid).get();
    if (!snapshot.exists) throw new AppError("FORBIDDEN", "هذا الحساب غير مسجّل في النظام.");

    const profile = docToPlain<{
      id: string;
      name?: string;
      email?: string;
      role?: UserRole;
      active?: boolean;
    }>(snapshot);

    if (profile.active === false) throw new AppError("INACTIVE");

    const user: SessionUser = {
      uid: decoded.uid,
      name: profile.name?.trim() || decoded.name || "مستخدم",
      email: profile.email || decoded.email || "",
      role: profile.role === "admin" ? "admin" : "sales",
      active: true,
    };
    sessionCache.set(decoded.uid, { user, at: Date.now() });
    return user;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (cached) return cached.user;
    console.error("[تعذّر قراءة ملف المستخدم]", error instanceof Error ? error.message : error);
    const fromToken = sessionFromVerifiedClaims({
      uid: decoded.uid,
      name: decoded.name,
      email: decoded.email,
      role: decoded.role,
    });
    if (!fromToken) {
      throw new AppError("UNAUTHENTICATED", "تعذّر التحقق من صلاحية الحساب. يرجى تسجيل الدخول مرة أخرى.");
    }
    const user: SessionUser = fromToken;
    sessionCache.set(decoded.uid, { user, at: Date.now() });
    return user;
  }
}

export async function requirePermission(request: Request, permission: Permission): Promise<SessionUser> {
  const user = await requireUser(request);
  if (!can(user.role, permission)) throw new AppError("FORBIDDEN");
  return user;
}

export function assertPermission(user: SessionUser, permission: Permission): void {
  if (!can(user.role, permission)) throw new AppError("FORBIDDEN");
}

export async function requireAdmin(request: Request): Promise<SessionUser> {
  const user = await requireUser(request);
  if (user.role !== "admin") throw new AppError("FORBIDDEN");
  return user;
}
