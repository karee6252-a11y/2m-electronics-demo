/**
 * تصنيف أخطاء الحصة والشبكة بدون الاعتماد على تفاصيل Firebase الداخلية.
 * الدوال هنا خالصة حتى يمكن اختبارها بدون Admin SDK.
 */

export const QUOTA_USER_MESSAGE =
  "الخدمة غير متاحة مؤقتًا بسبب ضغط الخدمة، برجاء المحاولة لاحقًا.";

export type FailureKind =
  | "quota"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "network"
  | "validation"
  | "server"
  | "empty";

export function isQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const code =
    typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  const text = `${message} ${code}`.toLowerCase();
  return (
    text.includes("resource_exhausted") ||
    text.includes("quota exceeded") ||
    text.includes("resource-exhausted") ||
    text.includes("ضغط الخدمة") ||
    text.includes("الحد اليومي") ||
    code === "8" ||
    code === "resource-exhausted" ||
    code === "QUOTA"
  );
}

export function classifyFailure(error: unknown): { kind: FailureKind; message: string } {
  if (error == null) {
    return { kind: "empty", message: "لا توجد بيانات لعرضها." };
  }

  const code =
    typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  const status =
    typeof error === "object" && error && "status" in error ? Number((error as { status: unknown }).status) : 0;
  const message = error instanceof Error ? error.message : String(error ?? "");

  if (isQuotaError(error)) {
    return { kind: "quota", message: QUOTA_USER_MESSAGE };
  }

  if (code === "UNAUTHENTICATED" || status === 401) {
    return { kind: "unauthorized", message: "انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى." };
  }
  if (code === "FORBIDDEN" || status === 403) {
    return { kind: "forbidden", message: "لا تملك صلاحية تنفيذ هذه العملية." };
  }
  if (code === "NOT_FOUND" || status === 404) {
    return { kind: "not_found", message: "العنصر المطلوب غير موجود." };
  }
  if (code === "VALIDATION" || status === 422) {
    return { kind: "validation", message: message || "البيانات المدخلة غير صحيحة، يرجى مراجعتها." };
  }
  if (code === "OFFLINE" || status === 503 || /تعذّر الاتصال|لا يوجد اتصال|failed to fetch|network/i.test(message)) {
    return { kind: "network", message: "تعذّر الاتصال بالخادم، تأكد من اتصالك بالإنترنت." };
  }
  if (code === "EMPTY") {
    return { kind: "empty", message: message || "لا توجد بيانات لعرضها." };
  }

  return { kind: "server", message: message || "حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى." };
}
