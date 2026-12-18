"use client";

import { KeyRound, Pencil, Plus, ShieldCheck, UsersRound } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";

import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { CheckboxInput, SelectInput, TextInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Badge, Card, PageHeader } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { EMPTY_MESSAGES, SUCCESS_MESSAGES } from "@/lib/messages";
import type { AppUser, Paginated, UserRole } from "@/lib/types";

const ROLE_LABEL: Record<UserRole, string> = { admin: "مدير", sales: "موظف مبيعات" };

export function UsersView() {
  const toast = useToast();
  const { user: current } = useAuth();
  const { data, error, isLoading, mutate } = useSWR<Paginated<AppUser>>("/api/users");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<UserRole>("sales");
  const [active, setActive] = useState(true);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [passwordTarget, setPasswordTarget] = useState<AppUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);

  function openForm(target: AppUser | null) {
    setEditing(target);
    setErrors({});
    setName(target?.name ?? "");
    setEmail(target?.email ?? "");
    setPhone(target?.phone ?? "");
    setRole(target?.role ?? "sales");
    setActive(target?.active ?? true);
    setPassword("");
    setFormOpen(true);
  }

  async function submit() {
    setErrors({});
    if (!name.trim()) {
      setErrors({ name: "اسم المستخدم مطلوب." });
      return;
    }
    if (!editing && password.length < 8) {
      setErrors({ password: "كلمة المرور يجب ألا تقل عن ٨ أحرف." });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/api/users/${editing.id}`, {
          name: name.trim(),
          phone: phone.trim(),
          role,
          active,
        });
        toast.success(SUCCESS_MESSAGES.updated);
      } else {
        await api.post("/api/users", {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          role,
          password,
        });
        toast.success(SUCCESS_MESSAGES.userCreated);
      }
      setFormOpen(false);
      void mutate();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details) setErrors(caught.details);
      toast.error(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword() {
    if (!passwordTarget) return;
    if (newPassword.length < 8) {
      toast.error("كلمة المرور يجب ألا تقل عن ٨ أحرف.");
      return;
    }
    setResetting(true);
    try {
      await api.post(`/api/users/${passwordTarget.id}/password`, { password: newPassword });
      toast.success("تم تعيين كلمة المرور الجديدة بنجاح.");
      setPasswordTarget(null);
      setNewPassword("");
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setResetting(false);
    }
  }

  const columns: Column<AppUser>[] = [
    {
      key: "name",
      title: "المستخدم",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-ink-800">{row.name}</p>
          <p className="truncate text-xs text-ink-500" dir="ltr">
            {row.email}
          </p>
        </div>
      ),
    },
    { key: "phone", title: "رقم الهاتف", hideOnMobile: true, render: (row) => <span dir="ltr">{row.phone || "—"}</span> },
    {
      key: "role",
      title: "الصلاحية",
      align: "center",
      render: (row) => <Badge tone={row.role === "admin" ? "brand" : "info"}>{ROLE_LABEL[row.role]}</Badge>,
    },
    {
      key: "active",
      title: "الحالة",
      align: "center",
      render: (row) => (row.active ? <Badge tone="success">مفعّل</Badge> : <Badge tone="danger">معطّل</Badge>),
    },
    {
      key: "lastLoginAt",
      title: "آخر دخول",
      align: "center",
      hideOnMobile: true,
      render: (row) => (row.lastLoginAt ? formatDateTime(row.lastLoginAt) : "—"),
    },
    {
      key: "actions",
      title: "إجراءات",
      align: "center",
      render: (row) => (
        <div className="flex items-center justify-center gap-1">
          <Button variant="ghost" size="icon" aria-label="تعديل" onClick={() => openForm(row)}>
            <Pencil className="size-4" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="إعادة تعيين كلمة المرور"
            onClick={() => {
              setPasswordTarget(row);
              setNewPassword("");
            }}
          >
            <KeyRound className="size-4" aria-hidden />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="المستخدمون"
        description="إدارة حسابات الموظفين والصلاحيات."
        icon={<UsersRound className="size-5" aria-hidden />}
        actions={
          <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => openForm(null)}>
            إضافة مستخدم
          </Button>
        }
      />

      <Card padded={false}>
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(row) => row.id}
          loading={isLoading}
          error={error ? errorMessage(error) : null}
          onRetry={() => void mutate()}
          emptyMessage={EMPTY_MESSAGES.users}
          mobileCard={(row) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-800">{row.name}</p>
                <p className="truncate text-xs text-ink-500" dir="ltr">
                  {row.email}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Badge tone={row.role === "admin" ? "brand" : "info"}>{ROLE_LABEL[row.role]}</Badge>
                {row.active ? <Badge tone="success">مفعّل</Badge> : <Badge tone="danger">معطّل</Badge>}
              </div>
            </div>
          )}
        />
      </Card>

      <Card>
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-700" aria-hidden />
          <div className="text-sm text-ink-600">
            <p className="font-bold text-ink-800">ملاحظات الأمان</p>
            <ul className="mt-1 list-inside list-disc space-y-1">
              <li>لا يمكن إنشاء حسابات من خارج النظام، المدير فقط ينشئ الحسابات.</li>
              <li>لا يمكن تعطيل حسابك الحالي أو تغيير صلاحيتك بنفسك.</li>
              <li>يجب بقاء مدير واحد مفعّل على الأقل في النظام.</li>
              <li>عند إعادة تعيين كلمة المرور يتم إنهاء جلسات المستخدم على كل الأجهزة.</li>
            </ul>
          </div>
        </div>
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "تعديل المستخدم" : "إضافة مستخدم جديد"}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              إلغاء
            </Button>
            <Button onClick={() => void submit()} loading={saving}>
              حفظ
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="الاسم"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
            required
            autoFocus
          />
          <TextInput
            label="البريد الإلكتروني"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
            dir="ltr"
            className="text-start"
            disabled={Boolean(editing)}
            hint={editing ? "لا يمكن تغيير البريد الإلكتروني بعد الإنشاء." : undefined}
            required
          />
          <TextInput
            label="رقم الهاتف"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            dir="ltr"
            className="text-start"
          />
          <SelectInput
            label="الصلاحية"
            value={role}
            onChange={(event) => setRole(event.target.value as UserRole)}
            options={[
              { value: "sales", label: "موظف مبيعات" },
              { value: "admin", label: "مدير" },
            ]}
            disabled={editing?.id === current?.uid}
          />
          {!editing ? (
            <TextInput
              label="كلمة المرور"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={errors.password}
              hint="٨ أحرف على الأقل."
              dir="ltr"
              className="text-start"
              required
            />
          ) : (
            <CheckboxInput
              label="الحساب مفعّل"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              disabled={editing.id === current?.uid}
              className="sm:col-span-2"
            />
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(passwordTarget)}
        onClose={() => setPasswordTarget(null)}
        title="إعادة تعيين كلمة المرور"
        description={passwordTarget?.name}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPasswordTarget(null)} disabled={resetting}>
              إلغاء
            </Button>
            <Button onClick={() => void resetPassword()} loading={resetting}>
              حفظ كلمة المرور
            </Button>
          </>
        }
      >
        <TextInput
          label="كلمة المرور الجديدة"
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          hint="٨ أحرف على الأقل."
          dir="ltr"
          className="text-start"
          required
          autoFocus
        />
      </Modal>
    </div>
  );
}
