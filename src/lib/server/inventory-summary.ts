import "server-only";

import { FieldValue } from "@/lib/demo/fake-firestore";

import {
  applyInventoryDelta,
  emptyInventorySummary,
  productInventoryContribution,
  type InventorySummaryShape,
} from "@/lib/stats-math";
import { db } from "@/lib/firebase/admin";

import { col } from "./collections";

const DOC_ID = "inventorySummary";
/** سقف تهيئة توافقية لمرة واحدة — ليس مسحًا غير محدود. */
const SEED_LIMIT = 400;

export type InventorySummaryResult = InventorySummaryShape & {
  initialized: boolean;
  approximate: boolean;
  source: string;
};

export async function readInventorySummary(): Promise<InventorySummaryResult | null> {
  const snapshot = await col.settings().doc(DOC_ID).get();
  if (!snapshot.exists) return null;
  const source = String(snapshot.get("source") ?? "unknown");
  if (source === "uninitialized") return null;
  const data = applyInventoryDelta(snapshot.data() as Partial<InventorySummaryShape>, emptyInventorySummary(), emptyInventorySummary());
  return {
    ...data,
    initialized: true,
    approximate: source.startsWith("seed-"),
    source,
  };
}

async function writeInventorySummary(data: InventorySummaryShape, source: string): Promise<void> {
  await col.settings().doc(DOC_ID).set(
    {
      ...data,
      source,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
}

/** تهيئة محدودة مرة واحدة عند غياب الملخص — لا تمسح كل المنتجات بلا حد. */
export async function ensureInventorySummary(): Promise<InventorySummaryResult> {
  const existing = await readInventorySummary();
  if (existing) return existing;

  const snapshot = await col.products().where("archived", "==", false).limit(SEED_LIMIT).get();
  let totals = emptyInventorySummary();
  for (const doc of snapshot.docs) {
    const contrib = productInventoryContribution(doc.data());
    totals = applyInventoryDelta(totals, emptyInventorySummary(), contrib);
  }
  const capped = snapshot.size >= SEED_LIMIT;
  const source = capped ? `seed-bounded-${SEED_LIMIT}` : "seed-complete";
  await writeInventorySummary(totals, source);
  return { ...totals, initialized: true, approximate: capped, source };
}

export async function replaceProductInInventorySummary(
  before: Parameters<typeof productInventoryContribution>[0] | null,
  after: Parameters<typeof productInventoryContribution>[0] | null,
): Promise<void> {
  const ref = col.settings().doc(DOC_ID);
  await db().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.get("source") === "uninitialized") {
      // لا نبدأ من صفر خاطئ — نترك التهيئة المحدودة لـ ensureInventorySummary
      return;
    }
    const current = applyInventoryDelta(snapshot.data() as Partial<InventorySummaryShape>, emptyInventorySummary(), emptyInventorySummary());
    const remove = before ? productInventoryContribution(before) : emptyInventorySummary();
    const add = after ? productInventoryContribution(after) : emptyInventorySummary();
    const next = applyInventoryDelta(current, remove, add);
    transaction.set(ref, { ...next, source: "incremental", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
}

export async function replaceProductInInventorySummarySafely(
  before: Parameters<typeof productInventoryContribution>[0] | null,
  after: Parameters<typeof productInventoryContribution>[0] | null,
): Promise<void> {
  try {
    await replaceProductInInventorySummary(before, after);
  } catch (error) {
    console.error("[ملخص المخزون] تعذّر التحديث", error);
  }
}
