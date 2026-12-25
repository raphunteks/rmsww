"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { createStaffAction, resetStaffPasswordAction, updateStaffAction } from "./actions";

export function CreateStaffDialog() {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setError(null); }}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Tambah staff
        </Button>
      </DialogTrigger>
      <DialogContent title="Tambah staff" description="Akun langsung aktif dengan role Staff. Bagikan kata sandi awal secara langsung, lalu minta staff menggantinya di halaman Profil.">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const res = await createStaffAction({ fullName: f.get("fullName"), email: f.get("email"), password: f.get("password") });
              if (res.ok) {
                toast.success("Staff berhasil ditambahkan.");
                setOpen(false);
                router.push(`/admin/staff/${res.data.id}`);
              } else setError(res.message);
            });
          }}
        >
          {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <Field label="Nama lengkap" htmlFor="fullName">
            <Input id="fullName" name="fullName" required maxLength={120} autoComplete="off" />
          </Field>
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" required autoComplete="off" />
          </Field>
          <Field label="Kata sandi awal" htmlFor="password" hint="Minimal 10 karakter, berisi huruf dan angka.">
            <Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
            <Button type="submit" disabled={pending}>{pending ? "Membuat akun…" : "Tambah staff"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditStaffForm({
  staff,
  isSelf,
}: {
  staff: { id: string; fullName: string; role: "superadmin" | "staff"; isActive: boolean; email: string };
  isSelf: boolean;
}) {
  const [v, setV] = useState({ fullName: staff.fullName, role: staff.role, isActive: staff.isActive });
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<null | "deactivate" | "reset">(null);
  const router = useRouter();

  const save = (next = v) =>
    start(async () => {
      const res = await updateStaffAction(staff.id, next);
      if (res.ok) {
        toast.success("Perubahan disimpan.");
        setConfirm(null);
        router.refresh();
      } else toast.error(res.message);
    });

  return (
    <div className="grid gap-5">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (staff.isActive && !v.isActive) setConfirm("deactivate");
          else save();
        }}
      >
        <Field label="Nama lengkap" htmlFor="s-name">
          <Input id="s-name" value={v.fullName} maxLength={120} onChange={(e) => setV({ ...v, fullName: e.target.value })} />
        </Field>
        <Field label="Email" htmlFor="s-email" hint="Email login tidak diubah dari sini.">
          <Input id="s-email" value={staff.email} readOnly />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role" htmlFor="s-role" hint={isSelf ? "Anda tidak bisa mengubah role sendiri." : undefined}>
            <NativeSelect id="s-role" value={v.role} disabled={isSelf} onChange={(e) => setV({ ...v, role: e.target.value as "staff" | "superadmin" })}>
              <option value="staff">Staff</option>
              <option value="superadmin">Superadmin</option>
            </NativeSelect>
          </Field>
          <Field label="Status" htmlFor="s-active" hint={isSelf ? "Anda tidak bisa menonaktifkan akun sendiri." : undefined}>
            <NativeSelect id="s-active" value={v.isActive ? "1" : "0"} disabled={isSelf} onChange={(e) => setV({ ...v, isActive: e.target.value === "1" })}>
              <option value="1">Aktif</option>
              <option value="0">Nonaktif</option>
            </NativeSelect>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan perubahan"}</Button>
          <Button type="button" variant="secondary" disabled={pending || !staff.isActive} onClick={() => setConfirm("reset")}>
            <KeyRound /> Kirim email reset kata sandi
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={confirm === "deactivate"}
        onOpenChange={(o) => setConfirm(o ? "deactivate" : null)}
        title="Nonaktifkan akun ini?"
        description="Akses langsung terputus, termasuk sesi yang sedang berjalan. Data yang pernah diinput tetap tersimpan dan tetap tercatat atas namanya."
        confirmLabel="Nonaktifkan akun"
        tone="danger"
        pending={pending}
        onConfirm={() => save()}
      />
      <ConfirmDialog
        open={confirm === "reset"}
        onOpenChange={(o) => setConfirm(o ? "reset" : null)}
        title="Buat tautan reset kata sandi?"
        description={`Tautan sekali pakai (berlaku 15 menit) akan dibuat untuk ${staff.email} dan disalin ke clipboard.`}
        confirmLabel="Buat tautan"
        pending={pending}
        onConfirm={() =>
          start(async () => {
            const res = await resetStaffPasswordAction(staff.id);
            if (res.ok) {
              try {
                await navigator.clipboard.writeText(res.data.resetUrl);
                toast.success("Tautan reset kata sandi disalin ke clipboard (berlaku 15 menit).");
              } catch {
                toast.success(`Tautan reset: ${res.data.resetUrl}`);
              }
            } else toast.error(res.message);
            setConfirm(null);
          })
        }
      />
    </div>
  );
}
