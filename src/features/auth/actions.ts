"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { homeFor, getAccess } from "@/lib/auth/session";
import { limit } from "@/lib/server/ratelimit";
import { FIELD_MESSAGES, MESSAGES } from "@/lib/errors";
import { passwordSchema } from "@/lib/server/staff";

export interface FormState {
  error?: string;
  success?: string;
}

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
}

function safeNext(next: unknown): string | null {
  return typeof next === "string" && /^\/(admin|staff)(\/[\w/-]*)?$/.test(next) ? next : null;
}

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Masukkan email dan kata sandi yang valid." };
  try {
    await limit(`login:${await clientIp()}`);
  } catch {
    return { error: "Terlalu banyak percobaan masuk. Tunggu satu menit lalu coba lagi." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Same message for unknown email, wrong password and banned (inactive) accounts.
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }
  const access = await getAccess();
  if (!access || !access.isActive) {
    await supabase.auth.signOut();
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }
  const next = safeNext(form.get("next"));
  const home = homeFor(access.role);
  redirect(next && next.startsWith(home.split("/").slice(0, 2).join("/")) ? next : home);
}

export async function requestResetAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Masukkan alamat email yang valid." };
  try {
    await limit(`reset:${await clientIp()}`);
  } catch {
    return { error: "Terlalu banyak permintaan. Tunggu satu menit lalu coba lagi." };
  }
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${env.appUrl}/auth/confirm?next=/reset-password/update`,
  });
  // Always the same response, whether or not the email exists.
  return { success: "Jika email terdaftar, tautan untuk mengatur ulang kata sandi sudah dikirim. Periksa kotak masuk Anda." };
}

const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"] });

export async function updatePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) {
    const confirmIssue = parsed.error.issues.some((i) => i.path[0] === "confirm");
    return { error: confirmIssue ? "Konfirmasi kata sandi tidak sama." : FIELD_MESSAGES.PASSWORD_WEAK };
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { error: "Tautan sudah kedaluwarsa. Minta tautan baru." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Kata sandi tidak dapat diperbarui. Gunakan kata sandi lain lalu coba lagi." };
  const access = await getAccess();
  if (!access?.isActive) {
    await supabase.auth.signOut();
    return { error: MESSAGES.ACCOUNT_INACTIVE };
  }
  return { success: "Kata sandi berhasil diperbarui." };
}
