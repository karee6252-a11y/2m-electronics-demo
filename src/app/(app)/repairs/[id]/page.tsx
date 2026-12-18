import type { Metadata } from "next";

import { RepairDetailView } from "./repair-detail-view";

export const metadata: Metadata = { title: "عملية الصيانة" };

export default async function RepairPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RepairDetailView repairId={id} />;
}
