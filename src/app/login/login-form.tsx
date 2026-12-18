"use client";

import { Eye, EyeOff, KeyRound, Loader2, LogIn, Mail } from "lucide-react";
import { useEffect, useState } from "react";

import { Logo } from "@/components/brand/logo";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SUCCESS_MESSAGES } from "@/lib/messages";

const SHOP_NAME = "مركز 2M لصيانة جميع أنواع الشاشات";

export function LoginForm() {
  const { signIn, resetPassword, loading, user, configured } = useAuth();
  const toast = useToast();

  const [email, setEmail] = useState("demo@2m-demo.local");
  const [password, setPassword] = useState("demo-password");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetting, setResetting] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!email.trim()) {
      setFormError("يرجى إدخال البريد الإلكتروني.");
      return;
    }
    if (!password) {
      setFormError("يرجى إدخال كلمة المرور.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      toast.success("تم تسجيل الدخول بنجاح.");
      window.location.assign("/");
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "تعذّر تسجيل الدخول، يرجى المحاولة مرة أخرى.");
      setSubmitting(false);
    }
  }

  async function onReset(event: React.FormEvent) {
    event.preventDefault();
    if (!resetEmail.trim()) {
      toast.error("يرجى إدخال البريد الإلكتروني.");
      return;
    }
    setResetting(true);
    try {
      await resetPassword(resetEmail);
      toast.success(SUCCESS_MESSAGES.passwordReset);
      setResetOpen(false);
      setResetEmail("");
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "تعذّر إرسال الرابط، يرجى المحاولة مرة أخرى.");
    } finally {
      setResetting(false);
    }
  }

  useEffect(() => {
    if (user) window.location.replace("/");
  }, [user]);

  if (loading || user || submitting) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-brand-50 to-white">
        <div className="flex flex-col items-center gap-4">
          <Logo size={92} priority />
          <span className="flex items-center gap-2 text-sm font-semibold text-ink-600">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {user || submitting ? "جارٍ فتح النظام..." : "جارٍ التحميل..."}
          </span>
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-bl from-brand-800 via-brand-700 to-brand-900 px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div
        aria-hidden
        className="pointer-events-none absolute -start-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -end-24 size-[28rem] rounded-full bg-brand-400/20 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="flex size-28 items-center justify-center rounded-3xl bg-white p-3 shadow-2xl">
            <Logo size={96} priority />
          </span>
          <h1 className="mt-4 text-xl font-extrabold text-white sm:text-2xl">{SHOP_NAME}</h1>
          <p className="mt-1 text-sm text-brand-100">نظام إدارة المبيعات والصيانة والمخزن</p>
        </div>

        <form
          onSubmit={onSubmit}
          noValidate
          className="rounded-2xl bg-white p-6 shadow-2xl sm:p-7"
          aria-label="نموذج تسجيل الدخول"
        >
          <h2 className="text-lg font-bold text-ink-900">تسجيل الدخول</h2>
          <p className="mt-1 text-sm text-ink-500">أدخل بيانات حسابك للمتابعة.</p>

          {!configured ? (
            <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
              إعدادات الاتصال بقاعدة البيانات غير مكتملة. يرجى مراجعة ملف الإعدادات قبل تسجيل الدخول.
            </p>
          ) : null}

          <div className="mt-5 flex flex-col gap-4">
            <TextInput
              label="البريد الإلكتروني"
              type="email"
              inputMode="email"
              autoComplete="username"
              dir="ltr"
              className="text-start"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              leading={<Mail className="size-4" aria-hidden />}
              required
            />

            <TextInput
              label="كلمة المرور"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              dir="ltr"
              className="text-start"
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              leading={<KeyRound className="size-4" aria-hidden />}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                >
                  {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              }
              required
            />
          </div>

          {formError ? (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
              {formError}
            </p>
          ) : null}

          <Button type="submit" size="lg" loading={submitting} className="mt-6 w-full" icon={<LogIn className="size-4" aria-hidden />}>
            {submitting ? "جارٍ تسجيل الدخول..." : "تسجيل الدخول"}
          </Button>

          <button
            type="button"
            onClick={() => {
              setResetEmail(email);
              setResetOpen(true);
            }}
            className="mt-4 w-full text-center text-sm font-semibold text-brand-700 transition hover:text-brand-900"
          >
            نسيت كلمة المرور؟
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-brand-100">
          الدخول متاح للموظفين المسجّلين فقط. لإنشاء حساب جديد يرجى التواصل مع المدير.
        </p>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="استعادة كلمة المرور"
        description="سيصلك رابط لإعادة تعيين كلمة المرور على بريدك الإلكتروني."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetOpen(false)} disabled={resetting}>
              إلغاء
            </Button>
            <Button onClick={onReset} loading={resetting}>
              إرسال الرابط
            </Button>
          </>
        }
      >
        <form onSubmit={onReset}>
          <TextInput
            label="البريد الإلكتروني"
            type="email"
            dir="ltr"
            className="text-start"
            placeholder="name@example.com"
            value={resetEmail}
            onChange={(event) => setResetEmail(event.target.value)}
            leading={<Mail className="size-4" aria-hidden />}
            required
          />
        </form>
      </Modal>
    </main>
  );
}
