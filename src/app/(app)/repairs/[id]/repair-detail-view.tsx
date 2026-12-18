"use client";

import { ArrowRight, MessageCircle, PackageCheck, Pencil, Plus, Printer, RefreshCcw, Tag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";

import { PurgeDialog } from "@/components/admin/purge-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { SelectInput, TextArea } from "@/components/ui/field";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, InfoRow, PageHeader, RepairStatusBadge, SectionTitle } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, formatShortDate } from "@/lib/format";
import { SUCCESS_MESSAGES } from "@/lib/messages";
import { REPAIR_STATUSES, isRepairDelivered, repairAccessoriesText, repairFaultsList, type Payment, type Repair, type RepairStatus, type RepairTimelineEntry } from "@/lib/types";
import {
  DELIVERED_WHATSAPP_STATUSES,
  deliveredWhatsAppMessage,
  notRepairedWhatsAppMessage,
  NOT_REPAIRED_WHATSAPP_STATUSES,
  openBlankTab,
  openWhatsApp,
  prefetchWhatsAppTemplates,
  REPAIRED_WHATSAPP_STATUSES,
  repairedWhatsAppMessage,
} from "@/lib/whatsapp";

import { DeliverRepairModal } from "./deliver-modal";
import { EditRepairModal } from "./edit-repair-modal";

interface RepairData {
  repair: Repair;
  timeline: RepairTimelineEntry[];
  payments: Payment[];
}

const SELECTABLE_STATUSES = REPAIR_STATUSES.filter((status) => status !== "تم التسليم");

export function RepairDetailView({ repairId }: { repairId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { hasPermission, user } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<RepairData>(`/api/repairs/${repairId}`);

  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<RepairStatus>("قيد الصيانة");
  const [statusNote, setStatusNote] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [faultOpen, setFaultOpen] = useState(false);
  const [faultText, setFaultText] = useState("");
  const [savingFault, setSavingFault] = useState(false);
  const [printing, setPrinting] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void mutate()} />;
  if (!data) return <ErrorState message="عملية الصيانة غير موجودة." />;

  const { repair } = data;
  const faults = repairFaultsList(repair);
  const delivered = isRepairDelivered(repair.status);
  const cancelled = repair.status === "ملغي";

  async function changeStatus() {
    setSavingStatus(true);
    const sendWhatsApp =
      !delivered &&
      (REPAIRED_WHATSAPP_STATUSES.has(nextStatus) ||
        NOT_REPAIRED_WHATSAPP_STATUSES.has(nextStatus) ||
        DELIVERED_WHATSAPP_STATUSES.has(nextStatus));
    const whatsappTab = sendWhatsApp ? openBlankTab() : null;
    if (whatsappTab) prefetchWhatsAppTemplates();
    try {
      await api.post(`/api/repairs/${repairId}/status`, { status: nextStatus, note: statusNote.trim() });
      toast.success(SUCCESS_MESSAGES.repairStatusUpdated);
      setStatusOpen(false);
      setStatusNote("");
      void mutate();
      if (whatsappTab) {
        const params = {
          name: repair.customerName,
          device: repair.device.deviceType,
          number: repair.number,
        };
        const message = DELIVERED_WHATSAPP_STATUSES.has(nextStatus)
          ? await deliveredWhatsAppMessage(params)
          : NOT_REPAIRED_WHATSAPP_STATUSES.has(nextStatus)
            ? await notRepairedWhatsAppMessage(params)
            : await repairedWhatsAppMessage(params);
        const opened = openWhatsApp(repair.customerPhone, message, whatsappTab);
        if (!opened) toast.error("لا يوجد رقم واتساب مسجّل لهذا العميل.");
      }
    } catch (caught) {
      whatsappTab?.close();
      toast.error(errorMessage(caught));
    } finally {
      setSavingStatus(false);
    }
  }

  async function addFault() {
    const text = faultText.trim();
    if (!text) {
      toast.error("اكتب وصف العطل أولًا.");
      return;
    }
    setSavingFault(true);
    try {
      await api.post(`/api/repairs/${repairId}/faults`, { text });
      toast.success(SUCCESS_MESSAGES.faultAdded);
      setFaultText("");
      setFaultOpen(false);
      void mutate();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setSavingFault(false);
    }
  }

  async function sendWhatsAppNow(kind: "repaired" | "notRepaired" | "delivered") {
    prefetchWhatsAppTemplates();
    const params = {
      name: repair.customerName,
      device: repair.device.deviceType,
      number: repair.number,
    };
    const message =
      kind === "delivered"
        ? await deliveredWhatsAppMessage(params)
        : kind === "notRepaired"
          ? await notRepairedWhatsAppMessage(params)
          : await repairedWhatsAppMessage(params);
    const opened = openWhatsApp(repair.customerPhone, message);
    if (!opened) toast.error("لا يوجد رقم واتساب مسجّل لهذا العميل.");
  }

  function openStatusModal() {
    setNextStatus(delivered ? "جاهز للاستلام" : repair.status === "تم الاستلام" ? "تحت الفحص" : "جاهز للاستلام");
    setStatusOpen(true);
  }

  async function print(document: "إيصال استلام" | "إيصال تسليم" | "ملصق جهاز") {
    setPrinting(document);
    try {
      await api.post("/api/print", { document, refId: repairId, copies: 1 });
      toast.success(SUCCESS_MESSAGES.printQueued);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setPrinting(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={repair.number}
        description={`${repair.customerName} — ${repair.device?.deviceType ?? ""}`}
        actions={
          <>
            <Button variant="outline" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => router.back()}>
              رجوع
            </Button>
            {hasPermission("repairs.updateDetails") ? (
              <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditOpen(true)}>
                تعديل البيانات
              </Button>
            ) : null}
            {hasPermission("repairs.updateDetails") && !cancelled ? (
              <Button variant="outline" icon={<Plus className="size-4" aria-hidden />} onClick={() => setFaultOpen(true)}>
                إضافة عطل
              </Button>
            ) : null}
            {hasPermission("repairs.updateStatus") && !cancelled ? (
              <Button variant="secondary" icon={<RefreshCcw className="size-4" aria-hidden />} onClick={openStatusModal}>
                {delivered ? "إرجاع الحالة" : "تغيير الحالة"}
              </Button>
            ) : null}
            {hasPermission("repairs.deliver") && !delivered && !cancelled ? (
              <Button icon={<PackageCheck className="size-4" aria-hidden />} onClick={() => setDeliverOpen(true)}>
                تسليم الجهاز
              </Button>
            ) : null}
            {hasPermission("records.delete") ? (
              <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleteOpen(true)}>
                حذف
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 no-print">
        <RepairStatusBadge status={repair.status} />
        {repair.remaining > 0 ? (
          <Badge tone="warning">متبقي {formatMoney(repair.remaining)}</Badge>
        ) : (
          <Badge tone="success">مسدّد بالكامل</Badge>
        )}
        {repair.expectedDeliveryAt && !delivered && new Date(repair.expectedDeliveryAt).getTime() < Date.now() ? (
          <Badge tone="danger">تجاوز موعد التسليم</Badge>
        ) : null}
      </div>

      <Card title="إجراءات العملية" className="no-print">
        <div className="flex flex-wrap gap-2">
          {hasPermission("repairs.updateDetails") ? (
            <Button icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditOpen(true)}>
              تعديل البيانات
            </Button>
          ) : null}
          {hasPermission("repairs.updateDetails") && !cancelled ? (
            <Button variant="secondary" icon={<Plus className="size-4" aria-hidden />} onClick={() => setFaultOpen(true)}>
              إضافة عطل
            </Button>
          ) : null}
          {hasPermission("repairs.updateStatus") && !cancelled ? (
            <Button variant="outline" icon={<RefreshCcw className="size-4" aria-hidden />} onClick={openStatusModal}>
              {delivered ? "إرجاع الحالة" : "تغيير الحالة"}
            </Button>
          ) : null}
          <Button
            variant="outline"
            icon={<MessageCircle className="size-4" aria-hidden />}
            onClick={() =>
              void sendWhatsAppNow(
                delivered ? "delivered" : repair.status === "لم يتم الإصلاح" ? "notRepaired" : "repaired",
              )
            }
          >
            فتح واتساب
          </Button>
        </div>
        <p className="mt-2 text-xs text-ink-500">
          التعديل وإضافة عطل وتغيير الحالة من هنا، من داخل صفحة العملية نفسها.
        </p>
      </Card>

      {hasPermission("printing.print") ? (
        <Card title="الطباعة" className="no-print">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={printing === "إيصال استلام"}
              icon={<Printer className="size-4" aria-hidden />}
              onClick={() => void print("إيصال استلام")}
            >
              إيصال الاستلام
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={printing === "ملصق جهاز"}
              icon={<Tag className="size-4" aria-hidden />}
              onClick={() => void print("ملصق جهاز")}
            >
              ملصق الجهاز
            </Button>
            {delivered ? (
              <Button
                variant="outline"
                size="sm"
                loading={printing === "إيصال تسليم"}
                icon={<Printer className="size-4" aria-hidden />}
                onClick={() => void print("إيصال تسليم")}
              >
                إيصال التسليم
              </Button>
            ) : null}
          </div>
          <p className="mt-2 text-xs text-ink-500">
            إعادة الطباعة لا تنشئ عملية جديدة، ويتم تسجيلها في سجل العمليات.
          </p>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="بيانات العملية" className="lg:col-span-2">
          <div className="grid gap-x-6 sm:grid-cols-2">
            <InfoRow label="رقم العملية" value={repair.number} />
            <InfoRow
              label="العميل"
              value={
                <Link href={`/customers/${repair.customerId}`} className="font-semibold text-brand-700">
                  {repair.customerName}
                </Link>
              }
            />
            <InfoRow label="رقم الهاتف" value={<span dir="ltr">{repair.customerPhone}</span>} />
            <InfoRow label="تاريخ ووقت الاستلام" value={formatDateTime(repair.receivedAt)} />
            <InfoRow label="الموظف المستلم" value={repair.receivedByName} />
            <InfoRow label="نوع الجهاز" value={repair.device?.deviceType} />
            <InfoRow label="المقاس" value={repair.device?.category} />
            <InfoRow label="الشركة المصنعة" value={repair.device?.brand} />
            <InfoRow label="الموديل" value={repair.device?.model} />
            <InfoRow label="الرقم التسلسلي" value={repair.device?.serial ? <span dir="ltr">{repair.device.serial}</span> : "—"} />
            <InfoRow label="رقم التعريف" value={repair.device?.imei ? <span dir="ltr">{repair.device.imei}</span> : "—"} />
            <InfoRow label="الخدمة" value={repair.serviceName} />
            <InfoRow label="الملحقات" value={repairAccessoriesText(repair) || "—"} />
            <InfoRow label="موعد التسليم المتوقع" value={repair.expectedDeliveryAt ? formatShortDate(repair.expectedDeliveryAt) : "—"} />
            <InfoRow label="تاريخ الإصلاح" value={repair.repairedAt ? formatDateTime(repair.repairedAt) : "—"} />
            <InfoRow label="تاريخ التسليم" value={repair.deliveredAt ? formatDateTime(repair.deliveredAt) : "—"} />
            <InfoRow label="موظف التسليم" value={repair.deliveredByName} />
          </div>

          <div className="mt-4 flex flex-col gap-3">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <SectionTitle>وصف العطل</SectionTitle>
                {hasPermission("repairs.updateDetails") && !cancelled ? (
                  <Button size="sm" variant="outline" icon={<Plus className="size-4" aria-hidden />} onClick={() => setFaultOpen(true)}>
                    إضافة عطل
                  </Button>
                ) : null}
              </div>
              <ul className="flex flex-col gap-2">
                {faults.map((fault, index) => (
                  <li key={`${fault}-${index}`} className="rounded-xl bg-ink-50 p-3 text-sm leading-relaxed text-ink-700">
                    {faults.length > 1 ? <span className="mb-1 block text-xs font-bold text-ink-500">عطل {index + 1}</span> : null}
                    {fault}
                  </li>
                ))}
              </ul>
            </div>
            {repair.conditionOnReceive ? (
              <div>
                <SectionTitle>حالة الجهاز عند الاستلام</SectionTitle>
                <p className="rounded-xl bg-ink-50 p-3 text-sm leading-relaxed text-ink-700">{repair.conditionOnReceive}</p>
              </div>
            ) : null}
            {repair.customerNotes ? (
              <div>
                <SectionTitle>ملاحظات العميل</SectionTitle>
                <p className="rounded-xl bg-ink-50 p-3 text-sm leading-relaxed text-ink-700">{repair.customerNotes}</p>
              </div>
            ) : null}
            {repair.technicianNotes ? (
              <div>
                <SectionTitle>ملاحظات الفني</SectionTitle>
                <p className="rounded-xl bg-ink-50 p-3 text-sm leading-relaxed text-ink-700">{repair.technicianNotes}</p>
              </div>
            ) : null}
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="الحساب">
            <InfoRow label="التكلفة التقديرية" value={formatMoney(repair.estimatedCost)} />
            <InfoRow label="قيمة الصيانة" value={formatMoney(repair.finalCost)} />
            <InfoRow label="الخصم" value={formatMoney(repair.discount)} />
            <InfoRow label="العربون" value={formatMoney(repair.deposit)} />
            <InfoRow label="إجمالي المدفوع" value={formatMoney(repair.paid)} />
            <InfoRow
              label="المتبقي"
              value={<span className={repair.remaining > 0 ? "font-bold text-amber-700" : "font-bold text-emerald-700"}>{formatMoney(repair.remaining)}</span>}
            />
            <InfoRow label="طريقة الدفع" value={repair.paymentMethod} />
          </Card>

          <Card title="السجل الزمني للحالات" padded={false}>
            {data.timeline.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-500">لا توجد تغييرات مسجّلة.</p>
            ) : (
              <ol className="flex flex-col gap-0 p-4">
                {data.timeline.map((entry, index) => (
                  <li key={entry.id} className="relative flex gap-3 pb-4 last:pb-0">
                    <span className="absolute end-[7px] top-4 h-full w-px bg-ink-200 last:hidden" aria-hidden />
                    <span className="relative z-10 mt-1 size-3.5 shrink-0 rounded-full border-2 border-brand-600 bg-white" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-ink-800">
                        {entry.fromStatus && entry.fromStatus !== entry.toStatus
                          ? `${entry.fromStatus} ← ${entry.toStatus}`
                          : entry.note || entry.toStatus}
                      </p>
                      <p className="text-xs text-ink-500">
                        {entry.byName} — {formatDateTime(entry.at)}
                      </p>
                      {entry.note && entry.fromStatus !== entry.toStatus ? (
                        <p className="mt-1 text-xs text-ink-600">{entry.note}</p>
                      ) : null}
                    </div>
                    <span className="sr-only">{index + 1}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card title="المدفوعات" padded={false}>
            {data.payments.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-500">لا توجد مدفوعات مسجّلة.</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {data.payments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0">
                      <span className={payment.voided ? "block text-sm font-semibold text-ink-400 line-through" : "block text-sm font-semibold text-ink-800"}>
                        {formatMoney(payment.amount)}
                        {payment.kind === "عربون" ? " — عربون" : ""}
                      </span>
                      <span className="block text-xs text-ink-500">
                        {payment.method} — {payment.byName} — {formatDateTime(payment.at)}
                      </span>
                    </span>
                    {payment.voided ? <Badge tone="danger">ملغاة</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Modal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="تغيير حالة الجهاز"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setStatusOpen(false)} disabled={savingStatus}>
              إلغاء
            </Button>
            <Button onClick={() => void changeStatus()} loading={savingStatus}>
              حفظ الحالة
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <SelectInput
            label="الحالة الجديدة"
            value={nextStatus}
            onChange={(event) => setNextStatus(event.target.value as RepairStatus)}
            options={SELECTABLE_STATUSES.filter((status) => status !== "ملغي" || user?.role === "admin").map((status) => ({
              value: status,
              label: status,
            }))}
          />
          <TextArea label="ملاحظة (اختياري)" value={statusNote} onChange={(event) => setStatusNote(event.target.value)} />
          {delivered ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              العملية متعلّمة كمُسلَّمة. اختَر الحالة الصحيحة (مثل جاهز للاستلام) ثم احفظ لإلغاء التسليم بالخطأ.
            </p>
          ) : null}
          <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-600">
            الحالة الحالية: <span className="font-bold">{repair.status}</span>
          </p>
        </div>
      </Modal>

      <DeliverRepairModal
        open={deliverOpen}
        onClose={() => setDeliverOpen(false)}
        repair={repair}
        onDelivered={() => void mutate()}
      />

      <EditRepairModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        repair={repair}
        onSaved={() => void mutate()}
      />

      <Modal
        open={faultOpen}
        onClose={() => setFaultOpen(false)}
        title="إضافة عطل جديد"
        description="يُضاف العطل إلى نفس العملية دون إنشاء عملية جديدة."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setFaultOpen(false)} disabled={savingFault}>
              إلغاء
            </Button>
            <Button onClick={() => void addFault()} loading={savingFault}>
              إضافة العطل
            </Button>
          </>
        }
      >
        <TextArea
          label="وصف العطل الجديد"
          value={faultText}
          onChange={(event) => setFaultText(event.target.value)}
          rows={4}
          required
          autoFocus
        />
      </Modal>

      <PurgeDialog
        open={deleteOpen}
        kind="repair"
        id={repairId}
        fallbackLabel={repair.number}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.push("/repairs")}
      />
    </div>
  );
}
