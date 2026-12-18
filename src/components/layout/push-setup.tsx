"use client";

import { getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";
import { Bell, BellOff, Smartphone } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { firebaseVapidKey, getFirebaseApp } from "@/lib/firebase/client";

type PushStatus = "checking" | "ready" | "prompt" | "denied" | "unsupported" | "ios-install";

function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandaloneApp() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

async function registerPushToken() {
  if (!(await isSupported()) || typeof Notification === "undefined" || !("serviceWorker" in navigator)) {
    throw new Error("هذا المتصفح لا يدعم إشعارات الهاتف.");
  }

  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js", {
    scope: "/firebase-cloud-messaging-push-scope",
  });
  await navigator.serviceWorker.ready;

  const messaging = getMessaging(getFirebaseApp());
  const token = await getToken(messaging, {
    ...(firebaseVapidKey ? { vapidKey: firebaseVapidKey } : {}),
    serviceWorkerRegistration: registration,
  });
  if (!token) throw new Error("تعذّر الحصول على رمز الجهاز.");

  await api.post("/api/notifications/register-device", {
    token,
    userAgent: navigator.userAgent.slice(0, 200),
  });

  return messaging;
}

/**
 * تسجيل جهاز المستخدم لاستقبال إشعارات الهاتف،
 * مع زر تفعيل واضح على الموبايل إذا لم يُمنح الإذن بعد.
 */
export function PushNotificationsSetup() {
  return null; // DEMO BUILD: push notifications are off
}

export function PushNotificationsSetupReal() {
  const toast = useToast();
  const [status, setStatus] = useState<PushStatus>("checking");
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const unsubscribeRef = useRef<(() => void) | undefined>(undefined);

  const listenForeground = useCallback(
    (messaging: ReturnType<typeof getMessaging>) => {
      unsubscribeRef.current?.();
      unsubscribeRef.current = onMessage(messaging, (payload) => {
        const title = payload.notification?.title ?? "إشعار جديد";
        const body = payload.notification?.body ?? "";
        toast.info(body ? `${title} — ${body}` : title);
      });
    },
    [toast],
  );

  const detectStatus = useCallback((): PushStatus => {
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) {
      if (isIosDevice() && !isStandaloneApp()) return "ios-install";
      return "unsupported";
    }
    if (isIosDevice() && !isStandaloneApp()) return "ios-install";
    if (Notification.permission === "denied") return "denied";
    if (Notification.permission === "default") return "prompt";
    return "ready";
  }, []);

  const setupIfGranted = useCallback(async () => {
    try {
      if (detectStatus() !== "ready") {
        setStatus(detectStatus());
        return;
      }
      const messaging = await registerPushToken();
      listenForeground(messaging);
      setStatus("ready");
    } catch {
      setStatus(detectStatus());
    }
  }, [detectStatus, listenForeground]);

  useEffect(() => {
    void setupIfGranted();
    const onVisible = () => {
      if (document.visibilityState === "visible") void setupIfGranted();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribeRef.current?.();
    };
  }, [setupIfGranted]);

  async function enable() {
    setBusy(true);
    try {
      if (detectStatus() === "ios-install") {
        setStatus("ios-install");
        return;
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "prompt");
        toast.warning("لم يتم السماح بالإشعارات. يمكنك تفعيلها لاحقًا من إعدادات المتصفح.");
        return;
      }
      const messaging = await registerPushToken();
      listenForeground(messaging);
      setStatus("ready");
      toast.success("تم تفعيل إشعارات الهاتف.");
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "تعذّر تفعيل إشعارات الهاتف.");
      setStatus(detectStatus());
    } finally {
      setBusy(false);
    }
  }

  if (dismissed || status === "checking" || status === "ready") return null;

  return (
    <div className="border-b border-brand-200 bg-brand-50 px-3 py-3 no-print lg:px-5">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700">
            {status === "denied" || status === "unsupported" ? (
              <BellOff className="size-4" aria-hidden />
            ) : status === "ios-install" ? (
              <Smartphone className="size-4" aria-hidden />
            ) : (
              <Bell className="size-4" aria-hidden />
            )}
          </span>
          <div>
            <p className="text-sm font-bold text-ink-800">تفعيل إشعارات الهاتف</p>
            <p className="mt-0.5 text-xs leading-5 text-ink-600">
              {status === "ios-install"
                ? "على الآيفون: اضغط مشاركة ثم «إضافة إلى الشاشة الرئيسية»، ثم افتح التطبيق من الأيقونة وفعّل الإشعارات."
                : status === "denied"
                  ? "الإشعارات مرفوضة من إعدادات المتصفح. افتح إعدادات الموقع وفعّل الإشعارات ثم أعد المحاولة."
                  : status === "unsupported"
                      ? "هذا المتصفح لا يدعم إشعارات الهاتف. استخدم كروم أو ثبّت التطبيق على الشاشة الرئيسية."
                      : "فعّل الإشعارات ليصلك تنبيه عند الفواتير الجديدة والأجهزة الجاهزة للاستلام."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {status === "prompt" ? (
            <Button size="sm" loading={busy} onClick={() => void enable()} icon={<Bell className="size-4" aria-hidden />}>
              تفعيل الإشعارات
            </Button>
          ) : status === "denied" ? (
            <Button size="sm" loading={busy} variant="outline" onClick={() => void enable()}>
              إعادة المحاولة
            </Button>
          ) : null}
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="min-h-10 rounded-xl px-3 text-sm font-semibold text-ink-500"
          >
            إخفاء
          </button>
        </div>
      </div>
    </div>
  );
}
