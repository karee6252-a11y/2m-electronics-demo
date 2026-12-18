import "server-only";

import { db } from "@/lib/firebase/admin";

export const COLLECTIONS = {
  users: "users",
  customers: "customers",
  devices: "devices",
  repairs: "repairs",
  invoices: "invoices",
  products: "products",
  stockMovements: "stockMovements",
  suppliers: "suppliers",
  payments: "payments",
  expenses: "expenses",
  notifications: "notifications",
  auditLogs: "auditLogs",
  settings: "settings",
  counters: "counters",
  printJobs: "printJobs",
  printers: "printers",
  pushTokens: "pushTokens",
  dailyStats: "dailyStats",
  notificationState: "notificationState",
  purchases: "purchases",
} as const;

export const col = {
  users: () => db().collection(COLLECTIONS.users),
  customers: () => db().collection(COLLECTIONS.customers),
  devices: () => db().collection(COLLECTIONS.devices),
  repairs: () => db().collection(COLLECTIONS.repairs),
  invoices: () => db().collection(COLLECTIONS.invoices),
  products: () => db().collection(COLLECTIONS.products),
  stockMovements: () => db().collection(COLLECTIONS.stockMovements),
  suppliers: () => db().collection(COLLECTIONS.suppliers),
  payments: () => db().collection(COLLECTIONS.payments),
  expenses: () => db().collection(COLLECTIONS.expenses),
  notifications: () => db().collection(COLLECTIONS.notifications),
  auditLogs: () => db().collection(COLLECTIONS.auditLogs),
  settings: () => db().collection(COLLECTIONS.settings),
  counters: () => db().collection(COLLECTIONS.counters),
  printJobs: () => db().collection(COLLECTIONS.printJobs),
  printers: () => db().collection(COLLECTIONS.printers),
  pushTokens: () => db().collection(COLLECTIONS.pushTokens),
  dailyStats: () => db().collection(COLLECTIONS.dailyStats),
  notificationState: () => db().collection(COLLECTIONS.notificationState),
  purchases: () => db().collection(COLLECTIONS.purchases),
  repairTimeline: (repairId: string) =>
    db().collection(COLLECTIONS.repairs).doc(repairId).collection("timeline"),
};

/** يحوّل مستند Firestore إلى كائن بسيط مع تحويل الطوابع الزمنية إلى نص ISO. */
export function docToPlain<T>(
  snapshot: FirebaseFirestore.DocumentSnapshot | FirebaseFirestore.QueryDocumentSnapshot,
): T {
  const data = snapshot.data() ?? {};
  const plain = deepPlain(data) as Record<string, unknown>;
  return { id: snapshot.id, ...plain } as T;
}

function deepPlain(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate().toISOString();
    }
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(deepPlain);
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      output[key] = deepPlain(item);
    }
    return output;
  }
  return value;
}
