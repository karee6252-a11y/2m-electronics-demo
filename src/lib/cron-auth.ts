/**
 * التحقق من طلبات الـ cron بدون الاعتماد على User-Agent.
 * السر يُمرَّر من البيئة؛ لا يُخزَّن هنا.
 */

export function authorizeCronRequest(options: {
  secret: string | undefined | null;
  authorizationHeader: string | null | undefined;
}): { ok: true } | { ok: false; reason: "missing_secret" | "invalid_auth" } {
  const secret = String(options.secret ?? "").trim();
  if (!secret) {
    return { ok: false, reason: "missing_secret" };
  }
  const auth = String(options.authorizationHeader ?? "");
  if (auth !== `Bearer ${secret}`) {
    return { ok: false, reason: "invalid_auth" };
  }
  return { ok: true };
}
