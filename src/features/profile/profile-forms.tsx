"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { changePasswordAction, updateNameAction } from "./actions";

export function NameForm({ initial, email, role }: { initial: string; email: string; role: string }) {
  const [name, setName] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await updateNameAction(name);
          if (res.ok) { toast.success("Nama diperbarui."); router.refresh(); }
          else toast.error(res.message);
        });
      }}
    >
      <Field label="Nama lengkap" htmlFor="p-name" hint="Data yang sudah Anda input tetap memakai nama saat data itu dibuat.">
        <Input id="p-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label="Email" htmlFor="p-email"><Input id="p-email" value={email} readOnly /></Field>
      <Field label="Role" htmlFor="p-role" hint="Role hanya bisa diubah oleh Superadmin lain."><Input id="p-role" value={role} readOnly /></Field>
      <Button type="submit" disabled={pending || !name.trim()} className="justify-self-start">{pending ? "Menyimpan…" : "Simpan nama"}</Button>
    </form>
  );
}

export function PasswordForm() {
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        if (f.get("next") !== f.get("confirm")) return toast.error("Konfirmasi kata sandi tidak sama.");
        start(async () => {
          const res = await changePasswordAction({ current: f.get("current"), next: f.get("next"), confirm: f.get("confirm") });
          if (res.ok) { toast.success("Kata sandi diperbarui."); form.reset(); }
          else toast.error(res.code === "FORBIDDEN" ? "Kata sandi saat ini salah." : res.message);
        });
      }}
    >
      <Field label="Kata sandi saat ini" htmlFor="current"><Input id="current" name="current" type="password" autoComplete="current-password" required /></Field>
      <Field label="Kata sandi baru" htmlFor="next" hint="Minimal 10 karakter, berisi huruf dan angka."><Input id="next" name="next" type="password" autoComplete="new-password" minLength={10} required /></Field>
      <Field label="Ulangi kata sandi baru" htmlFor="confirm"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
      <Button type="submit" disabled={pending} className="justify-self-start">{pending ? "Menyimpan…" : "Ganti kata sandi"}</Button>
    </form>
  );
}
