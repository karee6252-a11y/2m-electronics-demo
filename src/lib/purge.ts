export const PURGE_KINDS = [
  "customer",
  "invoice",
  "repair",
  "payment",
  "expense",
  "device",
  "product",
] as const;

export type PurgeKind = (typeof PURGE_KINDS)[number];

export const PURGE_KIND_LABEL: Record<PurgeKind, string> = {
  customer: "عميل",
  invoice: "فاتورة",
  repair: "صيانة",
  payment: "دفعة",
  expense: "مصروف",
  device: "جهاز",
  product: "منتج",
};

export const PURGE_CONFIRM_WORD = "حذف";

export interface PurgePreview {
  kind: PurgeKind;
  id: string;
  label: string;
  summary: string;
  counts: Record<string, number>;
}

export interface PurgeResult {
  deleted: true;
  kind: PurgeKind;
  id: string;
  label: string;
}
