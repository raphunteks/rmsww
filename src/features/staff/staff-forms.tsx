"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Link2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { createStaffAction, resetStaffPasswordAction, setStaffPasswordAction, updateStaffAction } from "./actions";
import {
  FormAlert, PASSWORD_HINT, StaffIdentityFields, mapStaffError, normalizeUsername, passwordError, validateStaffFields,
  type StaffFieldErrors,
} from "./staff-fields";

export interface StaffSummary {
  id: string;
  fullName: string;
  username: string | null;
  email: string | null;
  role: "superadmin" | "staff";
  isActive: boolean;
}

/** Display name for a staff account: name, else UserID, else email. */
export const staffName = (s: Pick<StaffSummary, "fullName" | "username" | "email">) => s.fullName || s.username || s.email || "(tanpa nama)";

/* ------------------------------------------------------------------ */
/* Tambah staff                                                        */
/* ------------------------------------------------------------------ */

const emptyCreate = { fullName: "", username: "", email: "", password: "" };

export function CreateStaffDialog() {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(emptyCreate);
  const [errors, setErrors] = useState<StaffFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const reset = () => {
    setV(emptyCreate);
    setErrors({});
    setError(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Tambah staff
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Tambah staff"
        description="Akun langsung aktif dengan role Staff dan bisa masuk memakai UserID atau email. Bagikan kata sandi awal secara langsung, lalu minta staff menggantinya di halaman Profil."
      >
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const local = validateStaffFields(v);
            setErrors(local);
            setError(null);
            if (Object.keys(local).length) return;
            start(async () => {
              const email = v.email.trim();
              const res = await createStaffAction({
                fullName: v.fullName.trim(),
                username: normalizeUsername(v.username),
                ...(email ? { email } : {}),
                password: v.password,
              });
              if (res.ok) {
                toast.success("Staff berhasil ditambahkan.");
                setOpen(false);
                reset();
                router.refresh();
              } else {
                const m = mapStaffError(res);
                setErrors(m.fields);
                setError(m.general ?? null);
              }
            });
          }}
        >
          <FormAlert message={error} />
          <StaffIdentityFields idPrefix="new-staff" value={v} errors={errors} onChange={(p) => setV({ ...v, ...p })} />
          <Field label="Kata sandi awal" htmlFor="new-staff-password" hint={PASSWORD_HINT} error={errors.password}>
            <Input
              id="new-staff-password"
              name="password"
              type="password"
              required
              minLength={10}
              maxLength={72}
              autoComplete="new-password"
              value={v.password}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "new-staff-password-error" : "new-staff-password-hint"}
              onChange={(e) => setV({ ...v, password: e.target.value })}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Membuat akun…" : "Tambah staff"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Ubah data (shared body: detail page and the row dialog)             */
/* ------------------------------------------------------------------ */

function StatusSwitch({ id, checked, disabled, onChange }: { id: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 items-center gap-3 self-start rounded-md text-sm font-semibold disabled:opacity-50"
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border-strong transition-colors",
          checked ? "bg-primary" : "bg-surface-2",
        )}
      >
        <span className={cn("size-5 rounded-full bg-surface shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
      </span>
      {checked ? "Aktif" : "Nonaktif"}
    </button>
  );
}

function StaffEditBody({
  staff,
  isSelf,
  idPrefix,
  onSaved,
  onCancel,
}: {
  staff: StaffSummary;
  isSelf: boolean;
  idPrefix: string;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const [v, setV] = useState({
    fullName: staff.fullName,
    username: staff.username ?? "",
    email: staff.email ?? "",
    role: staff.role,
    isActive: staff.isActive,
  });
  const [errors, setErrors] = useState<StaffFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  const save = () =>
    start(async () => {
      const email = v.email.trim();
      const res = await updateStaffAction(staff.id, {
        fullName: v.fullName.trim(),
        username: normalizeUsername(v.username),
        email, // "" clears the optional email
        role: v.role,
        isActive: v.isActive,
      });
      setConfirmDeactivate(false);
      if (res.ok) {
        toast.success("Perubahan disimpan.");
        setErrors({});
        setError(null);
        router.refresh();
        onSaved();
      } else {
        const m = mapStaffError(res);
        setErrors(m.fields);
        setError(m.general ?? null);
      }
    });

  return (
    <>
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const local = validateStaffFields(v);
        setErrors(local);
        setError(null);
        if (Object.keys(local).length) return;
        if (staff.isActive && !v.isActive) setConfirmDeactivate(true);
        else save();
      }}
    >
      <FormAlert message={error} />
      <StaffIdentityFields idPrefix={idPrefix} value={v} errors={errors} onChange={(p) => setV({ ...v, ...p })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role" htmlFor={`${idPrefix}-role`} hint={isSelf ? "Anda tidak bisa mengubah role sendiri." : undefined}>
          <NativeSelect
            id={`${idPrefix}-role`}
            value={v.role}
            disabled={isSelf}
            onChange={(e) => setV({ ...v, role: e.target.value as StaffSummary["role"] })}
          >
            <option value="staff">Staff</option>
            <option value="superadmin">Superadmin</option>
          </NativeSelect>
        </Field>
        <Field label="Status" htmlFor={`${idPrefix}-active`} hint={isSelf ? "Anda tidak bisa menonaktifkan akun sendiri." : undefined}>
          <StatusSwitch id={`${idPrefix}-active`} checked={v.isActive} disabled={isSelf} onChange={(isActive) => setV({ ...v, isActive })} />
        </Field>
      </div>
      <div className={cn("flex gap-2", onCancel ? "flex-col-reverse sm:flex-row sm:justify-end" : "flex-wrap")}>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Batal
          </Button>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan perubahan"}
        </Button>
      </div>
    </form>
      <ConfirmDialog
        open={confirmDeactivate}
        onOpenChange={setConfirmDeactivate}
        title="Nonaktifkan akun ini?"
        description="Akses langsung terputus, termasuk sesi yang sedang berjalan. Data yang pernah diinput tetap tersimpan dan tetap tercatat atas namanya."
        confirmLabel="Nonaktifkan akun"
        tone="danger"
        pending={pending}
        onConfirm={save}
      />
    </>
  );
}

export function EditStaffDialog({
  staff,
  isSelf,
  open,
  onOpenChange,
}: {
  staff: StaffSummary;
  isSelf: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Ubah data staff" description={`Perubahan untuk ${staffName(staff)} dicatat di log audit.`}>
        {/* Remount on open so the form always starts from the latest saved values. */}
        {open ? (
          <StaffEditBody staff={staff} isSelf={isSelf} idPrefix={`edit-${staff.id.slice(0, 8)}`} onSaved={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Atur kata sandi                                                     */
/* ------------------------------------------------------------------ */

export function SetPasswordDialog({
  staff,
  open,
  onOpenChange,
}: {
  staff: StaffSummary;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const p = `pw-${staff.id.slice(0, 8)}`;

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setPw("");
      setConfirm("");
      setErrors({});
      setError(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title="Atur kata sandi"
        description={`Kata sandi baru untuk ${staffName(staff)} langsung berlaku. Semua sesi aktif akun ini akan keluar.`}
      >
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const next: typeof errors = {};
            const weak = passwordError(pw);
            if (weak) next.password = weak;
            if (pw !== confirm) next.confirm = "Kata sandi tidak sama.";
            setErrors(next);
            setError(null);
            if (Object.keys(next).length) return;
            start(async () => {
              const res = await setStaffPasswordAction(staff.id, pw);
              if (res.ok) {
                toast.success("Kata sandi baru disimpan.");
                close(false);
                router.refresh();
              } else {
                const m = mapStaffError(res);
                if (m.fields.password) setErrors({ password: m.fields.password });
                else setError(m.general ?? res.message);
              }
            });
          }}
        >
          <FormAlert message={error} />
          <Field label="Kata sandi baru" htmlFor={`${p}-new`} hint={PASSWORD_HINT} error={errors.password}>
            <Input
              id={`${p}-new`}
              type="password"
              required
              minLength={10}
              maxLength={72}
              autoComplete="new-password"
              value={pw}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? `${p}-new-error` : `${p}-new-hint`}
              onChange={(e) => setPw(e.target.value)}
            />
          </Field>
          <Field label="Ulangi kata sandi baru" htmlFor={`${p}-confirm`} error={errors.confirm}>
            <Input
              id={`${p}-confirm`}
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              aria-invalid={Boolean(errors.confirm)}
              aria-describedby={errors.confirm ? `${p}-confirm-error` : undefined}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => close(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Menyimpan…" : "Simpan kata sandi"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Buat tautan reset                                                   */
/* ------------------------------------------------------------------ */

export function ResetLinkDialog({
  staff,
  open,
  onOpenChange,
}: {
  staff: StaffSummary;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const fieldId = `reset-${staff.id.slice(0, 8)}`;

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setUrl(null);
      setCopied(false);
    }
  };

  const copy = async (value: string, auto = false) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(auto ? "Tautan dibuat dan disalin ke clipboard." : "Tautan disalin ke clipboard.");
    } catch {
      if (auto) toast.success("Tautan dibuat. Salin dari kolom di bawah.");
      else toast.error("Tidak bisa menyalin otomatis. Salin tautan secara manual.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title="Buat tautan reset kata sandi"
        description={`Tautan sekali pakai untuk ${staffName(staff)}, berlaku 15 menit. Bagikan langsung kepada pemilik akun.`}
      >
        {url ? (
          <div className="grid gap-4">
            <Field label="Tautan reset" htmlFor={fieldId} hint="Tautan lama tidak berlaku lagi setelah dipakai.">
              <div className="flex gap-2">
                <Input id={fieldId} value={url} readOnly className="min-w-0 flex-1 text-sm" onFocus={(e) => e.currentTarget.select()} />
                <Button type="button" variant="secondary" onClick={() => copy(url)} aria-label="Salin tautan reset">
                  {copied ? <Check /> : <Copy />}
                  <span className="hidden sm:inline">{copied ? "Tersalin" : "Salin"}</span>
                </Button>
              </div>
            </Field>
            <div className="flex justify-end">
              <Button type="button" onClick={() => close(false)}>
                Selesai
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => close(false)}>
              Batal
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await resetStaffPasswordAction(staff.id);
                  if (res.ok) {
                    setUrl(res.data.resetUrl);
                    void copy(res.data.resetUrl, true);
                  } else toast.error(res.message);
                })
              }
            >
              <Link2 /> {pending ? "Membuat tautan…" : "Buat tautan"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Detail page                                                         */
/* ------------------------------------------------------------------ */

export function EditStaffForm({ staff, isSelf }: { staff: StaffSummary; isSelf: boolean }) {
  const [dialog, setDialog] = useState<null | "password" | "reset">(null);
  // Key on the saved values so the form resyncs after router.refresh().
  const key = [staff.fullName, staff.username, staff.email, staff.role, staff.isActive].join("|");
  return (
    <div className="grid gap-5">
      <StaffEditBody key={key} staff={staff} isSelf={isSelf} idPrefix="s" onSaved={() => undefined} />
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" onClick={() => setDialog("password")}>
          <KeyRound /> Atur kata sandi
        </Button>
        <Button type="button" variant="secondary" disabled={!staff.isActive} onClick={() => setDialog("reset")}>
          <Link2 /> Buat tautan reset
        </Button>
      </div>
      <SetPasswordDialog staff={staff} open={dialog === "password"} onOpenChange={(o) => setDialog(o ? "password" : null)} />
      <ResetLinkDialog staff={staff} open={dialog === "reset"} onOpenChange={(o) => setDialog(o ? "reset" : null)} />
    </div>
  );
}
