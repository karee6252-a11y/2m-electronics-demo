import type { Metadata } from "next";

import { SuppliersView } from "./suppliers-view";

export const metadata: Metadata = { title: "الموردون" };

export default function SuppliersPage() {
  return <SuppliersView />;
}
