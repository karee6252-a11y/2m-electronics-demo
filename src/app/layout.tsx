import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";

import { AppProviders } from "@/components/providers/app-providers";

import "./globals.css";

const arabicFont = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "نظام مركز 2M لصيانة جميع أنواع الشاشات",
    template: "%s | مركز 2M",
  },
  description: "نظام متكامل لإدارة المبيعات والصيانة والمخزن لمركز 2M لصيانة جميع أنواع الشاشات.",
  manifest: "/manifest.webmanifest",
  applicationName: "مركز 2M",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "مركز 2M",
  },
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1d34da",
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={arabicFont.variable}>
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
        <div
          aria-label="نسخة تجريبية"
          style={{ position: "fixed", insetInlineStart: 12, bottom: 12, zIndex: 9999, pointerEvents: "none",
            background: "#111827", color: "#fff", fontSize: 12, padding: "6px 12px", borderRadius: 999, opacity: 0.9 }}
        >
          نسخة تجريبية · بيانات وهمية
        </div>
      </body>
    </html>
  );
}
