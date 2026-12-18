import type { Metadata } from "next";

import { NewPurchaseView } from "./new-purchase-view";

export const metadata: Metadata = { title: "فاتورة مشتريات جديدة" };

export default function NewPurchasePage() {
  return <NewPurchaseView />;
}
