import type { Metadata } from "next";

import { InvoiceDetailView } from "./invoice-detail-view";

export const metadata: Metadata = { title: "تفاصيل الفاتورة" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InvoiceDetailView invoiceId={id} />;
}
