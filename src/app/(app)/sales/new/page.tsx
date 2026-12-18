import type { Metadata } from "next";

import { NewSaleView } from "./new-sale-view";

export const metadata: Metadata = { title: "فاتورة بيع جديدة" };

export default function NewSalePage() {
  return <NewSaleView />;
}
