import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingState } from "@/components/ui/feedback";

import { DeleteRecordsView } from "./delete-view";

export const metadata: Metadata = { title: "حذف" };

export default function DeletePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <DeleteRecordsView />
    </Suspense>
  );
}
