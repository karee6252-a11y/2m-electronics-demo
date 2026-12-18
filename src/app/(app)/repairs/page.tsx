import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingState } from "@/components/ui/feedback";

import { RepairsView } from "./repairs-view";

export const metadata: Metadata = { title: "الصيانة" };

export default function RepairsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <RepairsView />
    </Suspense>
  );
}
