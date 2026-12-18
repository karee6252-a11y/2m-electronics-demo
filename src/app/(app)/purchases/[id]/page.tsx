import type { Metadata } from "next";

import { PurchaseDetailView } from "./purchase-detail-view";

export const metadata: Metadata = { title: "تفاصيل فاتورة المشتريات" };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaseDetailView purchaseId={id} />;
}
