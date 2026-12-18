"use client";

import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { CameraOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/field";

/**
 * قارئ الباركود والرمز المربّع من كاميرا الجهاز،
 * مع إمكانية الإدخال اليدوي إذا كانت الكاميرا غير متاحة.
 */
export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = "مسح الرمز",
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError("الكاميرا غير متاحة على هذا الجهاز. يمكنك إدخال الرمز يدويًا.");
          return;
        }
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current ?? undefined,
          (result) => {
            if (result && !cancelled) {
              const text = result.getText().trim();
              if (text) {
                controlsRef.current?.stop();
                onDetected(text);
              }
            }
          },
        );
        if (cancelled) controls.stop();
        else controlsRef.current = controls;
      } catch {
        setError("تعذّر تشغيل الكاميرا. تأكد من السماح بالوصول إليها، أو أدخل الرمز يدويًا.");
      }
    };

    void start();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [open, onDetected]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="وجّه الكاميرا نحو الباركود أو الرمز المربّع."
      size="sm"
    >
      <div className="overflow-hidden rounded-xl bg-ink-900">
        {error ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-ink-200">
            <CameraOff className="size-8" aria-hidden />
            <p className="text-sm">{error}</p>
          </div>
        ) : (
          <video ref={videoRef} className="aspect-square w-full object-cover" muted playsInline />
        )}
      </div>

      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = manual.trim();
          if (value) {
            onDetected(value);
            setManual("");
          }
        }}
      >
        <TextInput
          label="إدخال الرمز يدويًا"
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          wrapperClassName="flex-1"
          placeholder="اكتب الرمز هنا"
        />
        <Button type="submit" className="mb-0.5">
          بحث
        </Button>
      </form>
    </Modal>
  );
}
