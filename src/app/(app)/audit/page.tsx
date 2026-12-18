import type { Metadata } from "next";

import { AuditView } from "./audit-view";

export const metadata: Metadata = { title: "سجل العمليات" };

export default function AuditPage() {
  return <AuditView />;
}
