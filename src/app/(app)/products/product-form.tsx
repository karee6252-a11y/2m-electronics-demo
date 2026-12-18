"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SectionTitle } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { parseAmount } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import type { Paginated, Product, Supplier } from "@/lib/types";

interface FormValues {
  name: string;
  barcode: string;
  category: string;
  brand: string;
  model: string;
  description: string;
  unit: string;
  quantity: string;
  minQuantity: string;
  costPrice: string;
  wholesalePrice: string;
  salePrice: string;
  supplierId: string;
  location: string;
  notes: string;
}

const EMPTY: FormValues = {
  name: "",
  barcode: "",
  category: "",
  brand: "",
  model: "",
  description: "",
  unit: "قطعة",
  quantity: "0",
  minQuantity: "0",
  costPrice: "0",
  wholesalePrice: "0",
  salePrice: "0",
  supplierId: "",
  location: "",
  notes: "",
};

const UNITS = ["قطعة", "علبة", "متر", "كيلو", "لفة", "طقم"];

export function ProductFormModal({
  open,
  onClose,
  product,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  product?: Product | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canSeeCost = hasPermission("products.viewCost");
  const canEditCost = hasPermission("products.editCost");

  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const { data: suppliers } = useSWR<Paginated<Supplier>>(open ? "/api/suppliers?limit=50" : null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setValues(
      product
        ? {
            name: product.name ?? "",
            barcode: product.barcode ?? "",
            category: product.category ?? "",
            brand: product.brand ?? "",
            model: product.model ?? "",
            description: product.description ?? "",
            unit: product.unit ?? "قطعة",
            quantity: String(product.quantity ?? 0),
            minQuantity: String(product.minQuantity ?? 0),
            costPrice: String(product.costPrice ?? 0),
            wholesalePrice: String(product.wholesalePrice ?? 0),
            salePrice: String(product.salePrice ?? 0),
            supplierId: product.supplierId ?? "",
            location: product.location ?? "",
            notes: product.notes ?? "",
          }
        : EMPTY,
    );
  }, [open, product]);

  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    setErrors({});

    if (!values.name.trim()) {
      setErrors({ name: "اسم المنتج مطلوب." });
      return;
    }
    if (parseAmount(values.salePrice) < 0) {
      setErrors({ salePrice: "سعر البيع لا يمكن أن يكون سالبًا." });
      return;
    }
    if (canEditCost && parseAmount(values.costPrice) < 0) {
      setErrors({ costPrice: "سعر التكلفة لا يمكن أن يكون سالبًا." });
      return;
    }
    if (canEditCost && parseAmount(values.wholesalePrice) < 0) {
      setErrors({ wholesalePrice: "سعر الجملة لا يمكن أن يكون سالبًا." });
      return;
    }

    setSaving(true);
    try {
      const base = {
        name: values.name.trim(),
        barcode: values.barcode.trim(),
        category: values.category.trim(),
        brand: values.brand.trim(),
        model: values.model.trim(),
        description: values.description.trim(),
        unit: values.unit.trim() || "قطعة",
        minQuantity: Math.max(0, Math.round(parseAmount(values.minQuantity))),
        salePrice: parseAmount(values.salePrice),
        supplierId: values.supplierId || undefined,
        location: values.location.trim(),
        notes: values.notes.trim(),
        ...(canEditCost
          ? {
              costPrice: parseAmount(values.costPrice),
              wholesalePrice: parseAmount(values.wholesalePrice),
            }
          : {}),
      };

      if (product) {
        await api.patch(`/api/products/${product.id}`, base);
      } else {
        await api.post("/api/products", {
          ...base,
          quantity: Math.max(0, Math.round(parseAmount(values.quantity))),
        });
      }

      toast.success(product ? SUCCESS_MESSAGES.updated : SUCCESS_MESSAGES.created);
      onSaved();
      onClose();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product ? "تعديل المنتج" : "إضافة منتج جديد"}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            حفظ
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div>
          <SectionTitle>البيانات الأساسية</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              label="اسم المنتج"
              value={values.name}
              onChange={(event) => update("name", event.target.value)}
              error={errors.name}
              required
              autoFocus
            />
            <TextInput
              label="الباركود"
              value={values.barcode}
              onChange={(event) => update("barcode", event.target.value)}
              error={errors.barcode}
              dir="ltr"
              className="text-start"
            />
            <TextInput label="التصنيف" value={values.category} onChange={(event) => update("category", event.target.value)} />
            <TextInput label="الشركة المصنعة" value={values.brand} onChange={(event) => update("brand", event.target.value)} />
            <TextInput label="الموديل" value={values.model} onChange={(event) => update("model", event.target.value)} />
            <SelectInput
              label="وحدة القياس"
              value={values.unit}
              onChange={(event) => update("unit", event.target.value)}
              options={UNITS.map((unit) => ({ value: unit, label: unit }))}
            />
          </div>
        </div>

        <div>
          <SectionTitle>الأسعار</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-3">
            {canSeeCost || canEditCost ? (
              <>
                <TextInput
                  label="سعر التكلفة"
                  value={values.costPrice}
                  onChange={(event) => update("costPrice", event.target.value)}
                  inputMode="decimal"
                  error={errors.costPrice}
                  readOnly={!canEditCost}
                />
                <TextInput
                  label="سعر الجملة"
                  value={values.wholesalePrice}
                  onChange={(event) => update("wholesalePrice", event.target.value)}
                  inputMode="decimal"
                  error={errors.wholesalePrice}
                  hint="ظاهر للمدير فقط. يمكن تعديله في أي وقت."
                  readOnly={!canEditCost}
                />
              </>
            ) : null}
            <TextInput
              label="سعر البيع"
              value={values.salePrice}
              onChange={(event) => update("salePrice", event.target.value)}
              inputMode="decimal"
              error={errors.salePrice}
            />
          </div>
        </div>

        <div>
          <SectionTitle>المخزون</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            {!product ? (
              <TextInput
                label="الكمية الافتتاحية"
                value={values.quantity}
                onChange={(event) => update("quantity", event.target.value)}
                inputMode="numeric"
                error={errors.quantity}
              />
            ) : (
              <TextInput label="الكمية الحالية" value={values.quantity} disabled hint="يتم تعديل الكمية من شاشة المخزون." />
            )}
            <TextInput
              label="الحد الأدنى للمخزون"
              value={values.minQuantity}
              onChange={(event) => update("minQuantity", event.target.value)}
              inputMode="numeric"
              error={errors.minQuantity}
            />
            <TextInput label="مكان التخزين" value={values.location} onChange={(event) => update("location", event.target.value)} />
            <SelectInput
              label="المورد"
              value={values.supplierId}
              onChange={(event) => update("supplierId", event.target.value)}
              placeholder="بدون مورد"
              options={(suppliers?.items ?? []).map((supplier) => ({ value: supplier.id, label: supplier.name }))}
            />
          </div>
        </div>

        <div>
          <SectionTitle>معلومات إضافية</SectionTitle>
          <div className="grid gap-4">
            <TextArea label="الوصف" value={values.description} onChange={(event) => update("description", event.target.value)} />
            <TextArea label="ملاحظات" value={values.notes} onChange={(event) => update("notes", event.target.value)} />
          </div>
        </div>
      </form>
    </Modal>
  );
}
