"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { RECOVERY_COOKIE, verifyRecoveryToken } from "@/lib/auth/recovery";
import { createSession, destroySession, getAccess, homeFor } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { getUserByEmail } from "@/lib/redis/store";
import { limit } from "@/lib/server/ratelimit";
import { FIELD_MESSAGES, MESSAGES } from "@/lib/errors";
import { issueResetTokenForEmail, passwordSchema, setUserPassword } from "@/lib/server/staff";

export interface FormState {
  error?: string;
  success?: string;
}

async function clientIp() {
  const h = await headers();
  if (process.env.VERCEL) {
    return h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  }
  return (h.get("x-forwarded-for") ?? "").split(",").at(-1)?.trim() || "unknown";
}

function safeNext(next: unknown): string | null {
  return typeof next === "string" && /^\/(admin|staff)(\/[\w/-]*)?$/.test(next) ? next : null;
}

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Masukkan email dan kata sandi yang valid." };
  try {
    const ip = await clientIp();
    await limit(`login-ip:${ip}`, 30, 60);
    await limit(`login:${ip}:${parsed.data.email}`, 10, 60);
    await limit(`login-acct:${parsed.data.email}`, 20, 15 * 60);
  } catch {
    return { error: "Terlalu banyak percobaan masuk. Tunggu satu menit lalu coba lagi." };
  }

  const user = await getUserByEmail(parsed.data.email);
  if (!user || !user.isActive) {
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }
  const ok = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!ok) {
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }

  await createSession(user.id);
  const next = safeNext(form.get("next"));
  const home = homeFor(user.role);
  redirect(next && next.startsWith(home.split("/").slice(0, 2).join("/")) ? next : home);
}

export async function requestResetAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Masukkan alamat email yang valid." };
  try {
    await limit(`reset:${await clientIp()}`, 5, 60);
    await limit(`reset-acct:${email.data}`, 3, 15 * 60);
  } catch {
    return { error: "Terlalu banyak permintaan. Tunggu satu menit lalu coba lagi." };
  }
  await issueResetTokenForEmail(email.data);
  return {
    success: "Jika email terdaftar, permintaan atur ulang kata sandi sudah dicatat. Hubungi Superadmin untuk tautan pemulihan.",
  };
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
  const access = await getAccess();
  const cookieStore = await cookies();
  if (!access || !verifyRecoveryToken(cookieStore.get(RECOVERY_COOKIE)?.value, access.userId)) {
    return { error: "Tautan sudah kedaluwarsa. Minta tautan baru." };
  }
  const updated = await setUserPassword(access.userId, parsed.data.password);
  cookieStore.delete(RECOVERY_COOKIE);
  if (!updated.isActive) {
    await destroySession();
    return { error: MESSAGES.ACCOUNT_INACTIVE };
  }
  return { success: "Kata sandi berhasil diperbarui." };
}
