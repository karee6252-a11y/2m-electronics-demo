/**
 * دوال جلسة خالصة — بدون Admin SDK — لاختبارات المصادقة الآمنة.
 */

export type ClaimRole = "admin" | "sales";

export function roleFromClaim(value: unknown): ClaimRole | null {
  return value === "admin" || value === "sales" ? value : null;
}

export interface TokenClaims {
  uid: string;
  name?: string | null;
  email?: string | null;
  role?: unknown;
}

/**
 * يبني جلسة من مطالبات الرمز فقط عندما يكون الدور موثوقًا.
 * إن نقص الدور: يُرجع null — لا افتراض admin.
 */
export function sessionFromVerifiedClaims(decoded: TokenClaims): {
  uid: string;
  name: string;
  email: string;
  role: ClaimRole;
  active: true;
} | null {
  const role = roleFromClaim(decoded.role);
  if (!role) return null;
  return {
    uid: decoded.uid,
    name: String(decoded.name || decoded.email || "مستخدم"),
    email: String(decoded.email || ""),
    role,
    active: true,
  };
}
