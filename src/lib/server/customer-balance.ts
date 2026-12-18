import "server-only";

import { col } from "./collections";

function balanceFromRecords(records: FirebaseFirestore.QueryDocumentSnapshot[], kind: "invoice" | "repair") {
  return records.reduce((balance, record) => {
    const status = record.get("status");
    if ((kind === "invoice" && status === "ملغاة") || (kind === "repair" && status === "ملغي")) return balance;

    const stored = Number(record.get("remaining"));
    if (Number.isFinite(stored)) return balance + Math.max(0, stored);

    const paid = Number(record.get("paid") ?? 0);
    const amount = kind === "invoice"
      ? Number(record.get("total") ?? 0)
      : Number(record.get("finalCost") ?? record.get("estimatedCost") ?? 0) - Number(record.get("discount") ?? 0);
    return balance + Math.max(0, amount - paid);
  }, 0);
}

/** Calculate current customer balances from invoices and repairs, never from the stale customer counter. */
export async function getCustomerBalances(customerIds: string[]) {
  const balances = new Map(customerIds.map((id) => [id, 0]));
  const uniqueIds = [...new Set(customerIds.filter(Boolean))];

  // Firestore `in` supports up to 30 values. Query small chunks to cover page sizes up to 50.
  for (let start = 0; start < uniqueIds.length; start += 30) {
    const ids = uniqueIds.slice(start, start + 30);
    const [invoices, repairs] = await Promise.all([
      col.invoices().where("customerId", "in", ids).get(),
      col.repairs().where("customerId", "in", ids).get(),
    ]);

    for (const snapshot of invoices.docs) {
      const id = String(snapshot.get("customerId") ?? "");
      if (balances.has(id)) balances.set(id, (balances.get(id) ?? 0) + balanceFromRecords([snapshot], "invoice"));
    }
    for (const snapshot of repairs.docs) {
      const id = String(snapshot.get("customerId") ?? "");
      if (balances.has(id)) balances.set(id, (balances.get(id) ?? 0) + balanceFromRecords([snapshot], "repair"));
    }
  }

  return balances;
}
