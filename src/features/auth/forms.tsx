"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { requestResetAction, signInAction, updatePasswordAction, type FormState } from "./actions";

function Alert({ state }: { state: FormState }) {
  if (state.error)
    return (
      <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger">
        {state.error}
      </p>
    );
  if (state.success)
    return (
      <p role="status" className="rounded-md border border-success/30 bg-success-soft px-3 py-2.5 text-sm text-success">
        {state.success}
      </p>
    );
  return null;
}

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-12" />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute top-1 right-1"
        aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        aria-pressed={show}
        onClick={() => setShow((s) => !s)}
      >
        {show ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action, pending] = useActionState(signInAction, notice ? { error: notice } : {});
  return (
    <form action={action} className="grid gap-5" noValidate>
      <Alert state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email atau UserID" htmlFor="identifier">
        <Input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
        />
      </Field>
      <Field label="Kata sandi" htmlFor="password">
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Memeriksa…" : "Masuk"}
      </Button>
      <Link href="/reset-password" className="justify-self-start text-sm font-semibold text-primary hover:underline">
        Lupa kata sandi?
      </Link>
    </form>
  );
}

export function ResetRequestForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState(requestResetAction, notice ? { error: notice } : {});
  return (
    <form action={action} className="grid gap-5" noValidate>
      <Alert state={state} />
      <Field label="Email akun" htmlFor="email" hint="Kami kirim tautan untuk membuat kata sandi baru.">
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Mengirim…" : "Kirim tautan reset"}
      </Button>
      <Link href="/login" className="justify-self-start text-sm font-semibold text-primary hover:underline">
        Kembali ke halaman masuk
      </Link>
    </form>
  );
}

export function UpdatePasswordForm() {
  const [state, action, pending] = useActionState(updatePasswordAction, {});
  if (state.success) {
    return (
      <div className="grid gap-5">
        <Alert state={state} />
        <Button asChild className="w-full">
          <Link href="/">Lanjut ke dashboard</Link>
        </Button>
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-5" noValidate>
      <Alert state={state} />
      <Field label="Kata sandi baru" htmlFor="password" hint="Minimal 10 karakter, berisi huruf dan angka.">
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field label="Ulangi kata sandi baru" htmlFor="confirm">
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan kata sandi"}
      </Button>
    </form>
  );
}
