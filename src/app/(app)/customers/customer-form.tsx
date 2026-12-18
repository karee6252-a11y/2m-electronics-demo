"use client";

import { useEffect, useState } from "react";
import { useSWRConfig } from "swr";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { TextArea, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import type { Customer } from "@/lib/types";

interface CustomerFormValues {
  name: string;
  phone: string;
  phone2: string;
  email: string;
  address: string;
  notes: string;
}

const EMPTY: CustomerFormValues = { name: "", phone: "", phone2: "", email: "", address: "", notes: "" };

export function CustomerFormModal({
  open,
  onClose,
  customer,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customer?: Customer | null;
  onSaved: (customer: Customer) => void;
}) {
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const [values, setValues] = useState<CustomerFormValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setValues(
      customer
        ? {
            name: customer.name ?? "",
            phone: customer.phone ?? "",
            phone2: customer.phone2 ?? "",
            email: customer.email ?? "",
            address: customer.address ?? "",
            notes: customer.notes ?? "",
          }
        : EMPTY,
    );
  }, [open, customer]);

  function update<K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});

    if (!values.name.trim()) {
      setErrors({ name: "اسم العميل مطلوب." });
      return;
    }
    if (!values.phone.trim()) {
      setErrors({ phone: "رقم الهاتف مطلوب." });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        phone: values.phone.trim(),
        phone2: values.phone2.trim(),
        email: values.email.trim(),
        address: values.address.trim(),
        notes: values.notes.trim(),
      };
      const saved = customer
        ? await api.patch<Customer>(`/api/customers/${customer.id}`, payload)
        : await api.post<Customer>("/api/customers", payload);
      await mutate(
        (key) =>
          typeof key === "string" &&
          (key.startsWith("/api/repairs") ||
            key.startsWith("/api/devices") ||
            key.startsWith("/api/invoices") ||
            key.startsWith("/api/payments") ||
            key.startsWith("/api/customers") ||
            key.startsWith("/api/dashboard") ||
            key.startsWith("/api/search")),
      );
      toast.success(customer ? SUCCESS_MESSAGES.updated : SUCCESS_MESSAGES.created);
      onSaved(saved);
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
      title={customer ? "تعديل بيانات العميل" : "إضافة عميل جديد"}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={submit} loading={saving}>
            حفظ
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <TextInput
          label="اسم العميل"
          value={values.name}
          onChange={(event) => update("name", event.target.value)}
          error={errors.name}
          required
          autoFocus
        />
        <TextInput
          label="رقم الهاتف"
          value={values.phone}
          onChange={(event) => update("phone", event.target.value)}
          error={errors.phone}
          inputMode="tel"
          dir="ltr"
          className="text-start"
          required
        />
        <TextInput
          label="رقم هاتف إضافي"
          value={values.phone2}
          onChange={(event) => update("phone2", event.target.value)}
          error={errors.phone2}
          inputMode="tel"
          dir="ltr"
          className="text-start"
        />
        <TextInput
          label="البريد الإلكتروني"
          type="email"
          value={values.email}
          onChange={(event) => update("email", event.target.value)}
          error={errors.email}
          dir="ltr"
          className="text-start"
        />
        <TextInput
          label="العنوان"
          value={values.address}
          onChange={(event) => update("address", event.target.value)}
          error={errors.address}
          wrapperClassName="sm:col-span-2"
        />
        <TextArea
          label="ملاحظات"
          value={values.notes}
          onChange={(event) => update("notes", event.target.value)}
          error={errors.notes}
          wrapperClassName="sm:col-span-2"
        />
      </form>
    </Modal>
  );
}
