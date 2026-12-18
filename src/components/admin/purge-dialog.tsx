"use client";

import { useEffect, useState } from "react";

import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { api, errorMessage } from "@/lib/api-client";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import { PURGE_CONFIRM_WORD, PURGE_KIND_LABEL, type PurgeKind, type PurgePreview } from "@/lib/purge";

export function PurgeDialog({
  open,
  kind,
  id,
  fallbackLabel,
  onClose,
  onDeleted,
}: {
  open: boolean;
  kind: PurgeKind | null;
  id: string | null;
  fallbackLabel?: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const toast = useToast();
  const [preview, setPreview] = useState<PurgePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !kind || !id) {
      setPreview(null);
      setConfirm("");
      setError(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    setError(null);
    setConfirm("");
    api
      .get<PurgePreview>(`/api/purge?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, kind, id]);

  async function submit() {
    if (!kind || !id) return;
    if (confirm.trim() !== PURGE_CONFIRM_WORD) {
      setError(`للتأكيد اكتب كلمة ${PURGE_CONFIRM_WORD}.`);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.post("/api/purge", { kind, id, confirm: confirm.trim() });
      toast.success(SUCCESS_MESSAGES.deleted);
      onDeleted();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDeleting(false);
    }
  }

  const title = kind ? `حذف ${PURGE_KIND_LABEL[kind]}` : "حذف";
  const label = preview?.label || fallbackLabel || "";

  return (
    <Modal
      open={open}
      onClose={deleting ? () => undefined : onClose}
      title={title}
      description={label ? `حذف نهائي: ${label}` : "لا يمكن التراجع عن هذه العملية."}
      size="sm"
      closeOnBackdrop={!deleting}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={deleting}>
            إلغاء
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={deleting} disabled={loadingPreview || Boolean(error && !preview)}>
            حذف نهائي
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {loadingPreview ? <p className="text-sm text-ink-500">جارٍ تجهيز تفاصيل الحذف...</p> : null}
        {preview ? (
          <>
            <p className="text-sm leading-relaxed text-ink-700">{preview.summary}</p>
            {Object.keys(preview.counts).length > 0 ? (
              <ul className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {Object.entries(preview.counts).map(([key, value]) => (
                  <li key={key} className="flex justify-between gap-3 py-0.5">
                    <span>{key}</span>
                    <span className="font-bold">{value}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        <TextInput
          label={`اكتب كلمة ${PURGE_CONFIRM_WORD} للتأكيد`}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="off"
          required
        />
        {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}
      </div>
    </Modal>
  );
}
