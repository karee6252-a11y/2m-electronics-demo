import type { Metadata } from "next";

import { ExpensesView } from "./expenses-view";

export const metadata: Metadata = { title: "المصروفات" };

export default function ExpensesPage() {
  return <ExpensesView />;
}
