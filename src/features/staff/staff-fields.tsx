"use client";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FIELD_MESSAGES } from "@/lib/errors";
import { normalizeUsername, usernameError } from "@/lib/validation/staff";

export { normalizeUsername };
export const USERNAME_HINT = "3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip. Dipakai untuk masuk.";
export const EMAIL_HINT = "Untuk lupa kata sandi mandiri.";
export const PASSWORD_HINT = "Minimal 10 karakter, berisi huruf dan angka.";

const MSG = {
  USERNAME_REQUIRED: "UserID wajib diisi.",
  USERNAME_INVALID: "UserID harus 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip.",
  USERNAME_TAKEN: "UserID sudah dipakai akun lain.",
  EMAIL_INVALID: "Format email tidak valid.",
  EMAIL_TAKEN: "Email sudah dipakai akun lain.",
  PASSWORD_WEAK: "Kata sandi minimal 10 karakter, berisi huruf dan angka.",
  FULL_NAME_INVALID: "Nama wajib diisi (maksimal 120 karakter).",
} as const;

export type StaffFieldKey = "fullName" | "username" | "email" | "password";
export type StaffFieldErrors = Partial<Record<StaffFieldKey, string>>;

export function passwordError(v: string): string | undefined {
  return v.length < 10 || v.length > 72 || !/[A-Za-z]/.test(v) || !/[0-9]/.test(v) ? MSG.PASSWORD_WEAK : undefined;
}

/** Client-side checks mirroring the server schema (the server stays the authority). */
export function validateStaffFields(v: { fullName: string; username: string; email: string; password?: string }): StaffFieldErrors {
  const e: StaffFieldErrors = {};
  const name = v.fullName.trim();
  if (!name || name.length > 120) e.fullName = MSG.FULL_NAME_INVALID;
  const u = usernameError(v.username);
  if (u) e.username = FIELD_MESSAGES[u] ?? MSG[u];
  const email = v.email.trim();
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) e.email = MSG.EMAIL_INVALID;
  if (v.password !== undefined) {
    const pw = passwordError(v.password);
    if (pw) e.password = pw;
  }
  return e;
}

/** Maps an ActionResult failure onto a field when its detail points at one; otherwise returns a general message. */
export function mapStaffError(res: { detail?: string; message: string }): { fields: StaffFieldErrors; general?: string } {
  const msg = (key: keyof typeof MSG) => (res.detail && FIELD_MESSAGES[res.detail]) || MSG[key];
  switch (res.detail) {
    case "USERNAME_TAKEN":
      return { fields: { username: msg("USERNAME_TAKEN") } };
    case "USERNAME_INVALID":
      return { fields: { username: msg("USERNAME_INVALID") } };
    case "USERNAME_REQUIRED":
      return { fields: { username: msg("USERNAME_REQUIRED") } };
    case "EMAIL_TAKEN":
      return { fields: { email: msg("EMAIL_TAKEN") } };
    case "EMAIL_INVALID":
      return { fields: { email: msg("EMAIL_INVALID") } };
    case "PASSWORD_WEAK":
      return { fields: { password: msg("PASSWORD_WEAK") } };
    case "FULL_NAME_INVALID":
      return { fields: { fullName: msg("FULL_NAME_INVALID") } };
    default:
      return { fields: {}, general: res.message };
  }
}

export function FormAlert({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}

/** Nama lengkap, UserID and Email (opsional): shared by Tambah staff, Ubah data and the detail page. */
export function StaffIdentityFields({
  idPrefix,
  value,
  errors,
  onChange,
}: {
  idPrefix: string;
  value: { fullName: string; username: string; email: string };
  errors: StaffFieldErrors;
  onChange: (patch: Partial<{ fullName: string; username: string; email: string }>) => void;
}) {
  const id = (k: string) => `${idPrefix}-${k}`;
  const describedBy = (k: StaffFieldKey, hasHint: boolean) => (errors[k] ? `${id(k)}-error` : hasHint ? `${id(k)}-hint` : undefined);
  return (
    <>
      <Field label="Nama lengkap" htmlFor={id("fullName")} error={errors.fullName}>
        <Input
          id={id("fullName")}
          name="fullName"
          required
          maxLength={120}
          autoComplete="off"
          value={value.fullName}
          aria-invalid={Boolean(errors.fullName)}
          aria-describedby={describedBy("fullName", false)}
          onChange={(e) => onChange({ fullName: e.target.value })}
        />
      </Field>
      <Field label="UserID" htmlFor={id("username")} hint={USERNAME_HINT} error={errors.username}>
        <Input
          id={id("username")}
          name="username"
          required
          maxLength={32}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={value.username}
          aria-invalid={Boolean(errors.username)}
          aria-describedby={describedBy("username", true)}
          onChange={(e) => onChange({ username: e.target.value })}
        />
      </Field>
      <Field label="Email (opsional)" htmlFor={id("email")} hint={EMAIL_HINT} error={errors.email}>
        <Input
          id={id("email")}
          name="email"
          type="email"
          inputMode="email"
          maxLength={254}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={value.email}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={describedBy("email", true)}
          onChange={(e) => onChange({ email: e.target.value })}
        />
      </Field>
    </>
  );
}
