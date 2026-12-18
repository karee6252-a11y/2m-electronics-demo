import { z } from "zod";

import { requireUser } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";
import { searchKey } from "@/lib/server/search-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ q: z.string().trim().min(2, "اكتب حرفين على الأقل للبحث.").max(80) });

interface SearchHit {
  kind: "عميل" | "جهاز" | "صيانة" | "فاتورة" | "منتج";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

async function safeSearch(
  label: string,
  run: () => Promise<FirebaseFirestore.QuerySnapshot>,
): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  try {
    const snapshot = await run();
    return snapshot.docs;
  } catch (error) {
    console.error(`[بحث شامل] فشل استعلام ${label}:`, error instanceof Error ? error.message : error);
    return [];
  }
}

/** بحث شامل سريع في العملاء والأجهزة والصيانة والفواتير والمنتجات. */
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { q } = parseQuery(request, schema);
    const key = searchKey(q);
    if (!key) return ok({ results: [] as SearchHit[] });

    // نبحث بـ searchTerms فقط (فهرس تلقائي) ثم نصفي المؤرشف في الذاكرة —
    // عشان استعلام مركّب ناقص ما يوقعش البحث كله.
    const [customers, devices, repairs, invoices, products] = await Promise.all([
      safeSearch("customers", () => col.customers().where("searchTerms", "array-contains", key).limit(10).get()),
      safeSearch("devices", () => col.devices().where("searchTerms", "array-contains", key).limit(10).get()),
      safeSearch("repairs", () => col.repairs().where("searchTerms", "array-contains", key).limit(8).get()),
      safeSearch("invoices", () => col.invoices().where("searchTerms", "array-contains", key).limit(8).get()),
      safeSearch("products", () => col.products().where("searchTerms", "array-contains", key).limit(10).get()),
    ]);

    const results: SearchHit[] = [
      ...repairs.map((doc) => ({
        kind: "صيانة" as const,
        id: doc.id,
        title: `${doc.get("number")} — ${doc.get("device.deviceType") ?? doc.get("device")?.deviceType ?? ""}`,
        subtitle: `${doc.get("customerName") ?? ""} — ${doc.get("status") ?? ""}`,
        href: `/repairs/${doc.id}`,
      })),
      ...invoices
        .filter((doc) => !doc.get("archived"))
        .map((doc) => ({
          kind: "فاتورة" as const,
          id: doc.id,
          title: String(doc.get("number") ?? ""),
          subtitle: `${doc.get("customerName") ?? ""} — ${doc.get("total") ?? 0}`,
          href: `/sales/${doc.id}`,
        })),
      ...customers
        .filter((doc) => !doc.get("archived"))
        .slice(0, 6)
        .map((doc) => ({
          kind: "عميل" as const,
          id: doc.id,
          title: String(doc.get("name") ?? ""),
          subtitle: String(doc.get("phone") ?? ""),
          href: `/customers/${doc.id}`,
        })),
      ...devices
        .filter((doc) => !doc.get("archived"))
        .slice(0, 6)
        .map((doc) => ({
          kind: "جهاز" as const,
          id: doc.id,
          title: `${doc.get("code") ?? ""} — ${doc.get("deviceType") ?? ""}`,
          subtitle: [doc.get("brand"), doc.get("model"), doc.get("customerName")].filter(Boolean).join(" — "),
          href: `/devices/${doc.id}`,
        })),
      ...products
        .filter((doc) => !doc.get("archived"))
        .slice(0, 6)
        .map((doc) => ({
          kind: "منتج" as const,
          id: doc.id,
          title: String(doc.get("name") ?? ""),
          subtitle: `${doc.get("code") ?? ""} — المتاح: ${doc.get("quantity") ?? 0}`,
          href: `/products/${doc.id}`,
        })),
    ];

    return ok({ results: results.slice(0, 25) });
  } catch (error) {
    return handleRouteError(error);
  }
}
