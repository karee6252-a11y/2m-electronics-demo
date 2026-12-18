import type { Metadata } from "next";

import { CustomerProfileView } from "./customer-profile-view";

export const metadata: Metadata = { title: "ملف العميل" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerProfileView customerId={id} />;
}
