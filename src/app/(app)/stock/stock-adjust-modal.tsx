"use client";

import { useEffect, useState } from "react";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { api, errorMessage } from "@/lib/api-client";
import { formatNumber, parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import type { Product, StockMovementType } from "@/lib/types";

/** أنواع الحركة المتاحة يدويًا (البيع يُسجَّل تلقائيًا من الفواتير). */
const MANUAL_TYPES: StockMovementType[] = [
  "إضافة للمخزون",
  "صرف من المخزون",
  "مرتجع",
  "تعديل كمية",
  "جرد",
];

const ABSOLUTE_TYPES = new Set<StockMovementType>(["تعديل كمية", "جرد"]);

export function StockAdjustModal({
  open,
  onClose,
  product,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<StockMovementType>("إضافة للمخزون");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType("إضافة للمخزون");
    setQuantity("");
    setReason("");
  }, [open]);

  if (!product) return null;

  const value = Math.max(0, Math.round(parseAmount(quantity)));
  const absolute = ABSOLUTE_TYPES.has(type);
  const projected = absolute
    ? value
    : type === "صرف من المخزون"
      ? product.quantity - value
      : product.quantity + value;

  async function submit() {
    if (!absolute && value <= 0) {
      toast.error("يرجى إدخال كمية أكبر من صفر.");
      return;
    }
    if (projected < 0) {
      toast.error(`الكمية غير كافية. المتاح حاليًا: ${product?.quantity ?? 0}.`);
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/stock/adjust", {
        productId: product?.id,
        type,
        quantity: value,
        reason: reason.trim(),
      });
      toast.success(SUCCESS_MESSAGES.stockAdjusted);
      onSaved();
      onClose();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="حركة مخزن"
      description={product.name}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            تنفيذ الحركة
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-700">
          الكمية الحالية: <span className="font-bold">{formatNumber(product.quantity)}</span> {product.unit}
        </p>

        <SelectInput
          label="نوع الحركة"
          value={type}
          onChange={(event) => setType(event.target.value as StockMovementType)}
          options={MANUAL_TYPES.map((item) => ({ value: item, label: item }))}
        />

        <TextInput
          label={absolute ? "الرصيد الجديد" : "الكمية"}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          inputMode="numeric"
          hint={absolute ? "أدخل الرصيد الفعلي بعد الجرد." : undefined}
          required
        />

        <p className="text-sm text-ink-600">
          الكمية بعد الحركة: <span className="font-bold text-brand-700">{formatNumber(Math.max(0, projected))}</span>
        </p>

        <TextArea label="السبب" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
    </Modal>
  );
}
