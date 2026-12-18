/**
 * جميع رسائل النظام باللغة العربية.
 * أي خطأ تقني يُترجم إلى رسالة عربية مفهومة قبل عرضه للمستخدم.
 */

export const RESPONSE_CODES = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION: "VALIDATION",
  CONFLICT: "CONFLICT",
  INACTIVE: "INACTIVE",
  RATE_LIMIT: "RATE_LIMIT",
  OFFLINE: "OFFLINE",
  QUOTA: "QUOTA",
  SERVER: "SERVER",
} as const;

export type ResponseCode = keyof typeof RESPONSE_CODES;

export const ERROR_MESSAGES: Record<ResponseCode, string> = {
  UNAUTHENTICATED: "انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى.",
  FORBIDDEN: "لا تملك صلاحية تنفيذ هذه العملية.",
  NOT_FOUND: "العنصر المطلوب غير موجود.",
  VALIDATION: "البيانات المدخلة غير صحيحة، يرجى مراجعتها.",
  CONFLICT: "تعذّر إتمام العملية بسبب تعارض في البيانات، يرجى المحاولة مرة أخرى.",
  INACTIVE: "هذا الحساب معطّل، يرجى التواصل مع المدير.",
  RATE_LIMIT: "عدد المحاولات كبير، يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.",
  OFFLINE: "لا يوجد اتصال بالإنترنت. يرجى الاتصال بالإنترنت لإتمام هذه العملية.",
  QUOTA: "الخدمة غير متاحة مؤقتًا بسبب ضغط الخدمة، برجاء المحاولة لاحقًا.",
  SERVER: "حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى.",
};

export { QUOTA_USER_MESSAGE } from "@/lib/quota";

/** ترجمة أخطاء تسجيل الدخول القادمة من خدمة المصادقة إلى العربية. */
const AUTH_ERROR_MAP: Record<string, string> = {
  "auth/invalid-email": "البريد الإلكتروني غير صحيح.",
  "auth/user-disabled": "هذا الحساب معطّل، يرجى التواصل مع المدير.",
  "auth/user-not-found": "بيانات الدخول غير صحيحة.",
  "auth/wrong-password": "بيانات الدخول غير صحيحة.",
  "auth/invalid-credential": "بيانات الدخول غير صحيحة.",
  "auth/invalid-login-credentials": "بيانات الدخول غير صحيحة.",
  "auth/too-many-requests": "تم إيقاف المحاولات مؤقتًا بسبب كثرة المحاولات الخاطئة، يرجى المحاولة لاحقًا.",
  "auth/network-request-failed": "تعذّر الاتصال بالخادم، تأكد من اتصالك بالإنترنت.",
  "auth/missing-password": "يرجى إدخال كلمة المرور.",
  "auth/missing-email": "يرجى إدخال البريد الإلكتروني.",
  "auth/weak-password": "كلمة المرور ضعيفة، يجب ألا تقل عن ٨ أحرف.",
  "auth/email-already-in-use": "هذا البريد الإلكتروني مستخدم بالفعل.",
  "auth/email-already-exists": "هذا البريد الإلكتروني مستخدم بالفعل.",
  "auth/requires-recent-login": "يرجى تسجيل الدخول مرة أخرى لإتمام هذه العملية.",
  "auth/id-token-expired": "انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى.",
  "auth/argument-error": "بيانات الدخول غير صحيحة.",
};

export function translateAuthError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  if (code && AUTH_ERROR_MAP[code]) return AUTH_ERROR_MAP[code];
  if (typeof navigator !== "undefined" && !navigator.onLine) return ERROR_MESSAGES.OFFLINE;
  return "تعذّر تسجيل الدخول، يرجى التأكد من البيانات والمحاولة مرة أخرى.";
}

export const SUCCESS_MESSAGES = {
  saved: "تم حفظ البيانات بنجاح.",
  created: "تمت الإضافة بنجاح.",
  updated: "تم التحديث بنجاح.",
  archived: "تمت الأرشفة بنجاح.",
  restored: "تمت إعادة التفعيل بنجاح.",
  invoiceCreated: "تم إنشاء الفاتورة بنجاح.",
  repairCreated: "تم استلام الجهاز بنجاح.",
  repairStatusUpdated: "تم تحديث حالة الجهاز.",
  faultAdded: "تمت إضافة العطل بنجاح.",
  delivered: "تمت عملية التسليم بنجاح.",
  paymentRecorded: "تم تسجيل الدفعة بنجاح.",
  printQueued: "تمت إضافة المستند إلى قائمة انتظار الطباعة.",
  passwordReset: "تم إرسال رابط إعادة تعيين كلمة المرور إلى البريد الإلكتروني.",
  userCreated: "تم إنشاء المستخدم بنجاح.",
  stockAdjusted: "تم تعديل المخزون بنجاح.",
  deleted: "تم الحذف نهائيًا.",
} as const;

export const EMPTY_MESSAGES = {
  generic: "لا توجد بيانات لعرضها.",
  customers: "لا يوجد عملاء حتى الآن.",
  devices: "لا توجد أجهزة مسجّلة.",
  repairs: "لا توجد عمليات صيانة.",
  invoices: "لا توجد فواتير.",
  products: "لا توجد منتجات في المخزن.",
  suppliers: "لا يوجد موردون.",
  payments: "لا توجد مدفوعات مسجّلة.",
  notifications: "لا توجد إشعارات.",
  deviceAlerts: "لا توجد أجهزة خلصت صيانتها وبانتظار التسليم.",
  audit: "لا توجد عمليات مسجّلة.",
  search: "لا توجد نتائج مطابقة لبحثك.",
  printQueue: "لا توجد مهام طباعة.",
  users: "لا يوجد مستخدمون.",
} as const;

export const LOADING_MESSAGE = "جارٍ التحميل...";
export const SAVING_MESSAGE = "جارٍ الحفظ...";
