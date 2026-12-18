import type { Metadata } from "next";

import { PrintQueueView } from "./print-queue-view";

export const metadata: Metadata = { title: "قائمة الطباعة" };

export default function PrintQueuePage() {
  return <PrintQueueView />;
}
