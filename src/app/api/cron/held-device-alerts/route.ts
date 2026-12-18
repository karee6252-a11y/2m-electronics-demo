import { authorizeCronRequest } from "@/lib/cron-auth";
import { listHeldDeviceAlerts, notifyHeldDeviceAlerts } from "@/lib/server/held-device-alerts";
import { AppError, handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * يتطلب CRON_SECRET عبر Authorization: Bearer <secret>.
 * لا يعتمد على User-Agent ولا على صلاحيات مستخدم عادي.
 * إن لم يُضبط السر: رفض مغلق (fail closed) — بما في ذلك الإنتاج وVercel.
 *
 * التطوير المحلي: عيّن CRON_SECRET في .env.local ثم استدعِ:
 *   Authorization: Bearer <نفس القيمة>
 */
function assertCronAuthorized(request: Request): void {
  const result = authorizeCronRequest({
    secret: process.env.CRON_SECRET,
    authorizationHeader: request.headers.get("authorization"),
  });
  if (result.ok) return;
  if (result.reason === "missing_secret") {
    throw new AppError("FORBIDDEN", "إعدادات الجدولة غير مكتملة.");
  }
  throw new AppError("UNAUTHENTICATED");
}

/** فحص يومي: يرسل تنبيهًا للأجهزة التي خلصت صيانتها وبقالها 15 يوم بدون تسليم. */
export async function GET(request: Request) {
  try {
    assertCronAuthorized(request);

    const { items, pendingNotify } = await listHeldDeviceAlerts();
    const notified = await notifyHeldDeviceAlerts(pendingNotify);
    return ok({
      total: items.length,
      overdueCount: items.filter((item) => item.overdue).length,
      notified,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
