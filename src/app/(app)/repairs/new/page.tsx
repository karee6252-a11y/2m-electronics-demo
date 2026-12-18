import type { Metadata } from "next";

import { NewRepairView } from "./new-repair-view";

export const metadata: Metadata = { title: "استلام جهاز" };

export default function NewRepairPage() {
  return <NewRepairView />;
}
