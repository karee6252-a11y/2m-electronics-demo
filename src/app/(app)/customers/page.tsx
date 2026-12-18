import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingState } from "@/components/ui/feedback";

import { CustomersView } from "./customers-view";

export const metadata: Metadata = { title: "العملاء" };

export default function CustomersPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CustomersView />
    </Suspense>
  );
}
