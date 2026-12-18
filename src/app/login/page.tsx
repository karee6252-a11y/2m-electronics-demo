import type { Metadata } from "next";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "تسجيل الدخول",
  description: "تسجيل الدخول إلى نظام مركز 2M لصيانة جميع أنواع الشاشات.",
};

export default function LoginPage() {
  return <LoginForm />;
}
