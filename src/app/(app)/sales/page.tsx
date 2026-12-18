import type { Metadata } from "next";

import { SalesView } from "./sales-view";

export const metadata: Metadata = { title: "المبيعات" };

export default function SalesPage() {
  return <SalesView />;
}
