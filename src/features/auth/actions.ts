"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { RECOVERY_COOKIE, verifyRecoveryToken } from "@/lib/auth/recovery";
import { createSession, destroySession, getAccess, homeFor } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { getUserByEmail, getUserByUsername } from "@/lib/redis/store";
import { limit } from "@/lib/server/ratelimit";
import { FIELD_MESSAGES, MESSAGES } from "@/lib/errors";
import { issueResetTokenForEmail, passwordSchema, setUserPassword } from "@/lib/server/staff";
import { parseLoginIdentifier } from "@/lib/validation/staff";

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

const LOGIN_FAILED = "UserID/email atau kata sandi salah, atau akun tidak aktif.";
const LOGIN_RATE_LIMITED = "Terlalu banyak percobaan masuk. Tunggu satu menit lalu coba lagi.";
/**
 * Well-formed scrypt hash of a random throwaway secret. Unknown or inactive accounts are still
 * verified against it, so every failed login costs the same scrypt work (no timing oracle).
 */
const DUMMY_PASSWORD_HASH =
  "scrypt$16384$8$1$c19106f60606a2dc91ee4b6a59fee977$" +
  "a83d7fcb9c4bfbc17057bc77517738b48fc48ba09eda76ae43c093732dcd4c27671e823fdca9c7c3a7bd3622a7f789b252118c21a6bfa53cd5edb0132acbedc0";
const passwordInput = z.string().min(1).max(200);

/** Login accepts an email (contains "@") or a staff UserID in the `identifier` field. */
export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const rawIdentifier = form.get("identifier") ?? form.get("email");
  const identifier = typeof rawIdentifier === "string" ? rawIdentifier.trim().toLowerCase() : "";
  const password = passwordInput.safeParse(form.get("password"));
  if (!identifier || identifier.length > 254 || !password.success) {
    return { error: "Masukkan email atau UserID dan kata sandi." };
  }
  try {
    const ip = await clientIp();
    await limit(`login-ip:${ip}`, 30, 60);
    await limit(`login:${ip}:${identifier}`, 10, 60);
    await limit(`login-acct:${identifier}`, 20, 15 * 60);
  } catch {
    return { error: LOGIN_RATE_LIMITED };
  }

  // Malformed identifiers fail exactly like unknown accounts (no enumeration hints).
  const parsed = parseLoginIdentifier(identifier);
  const user = !parsed
    ? null
    : parsed.kind === "email"
      ? await getUserByEmail(parsed.value)
      : await getUserByUsername(parsed.value);
  if (user) {
    // Per-account limit independent of how the account is named (email vs UserID).
    try {
      await limit(`login-acct-id:${user.id}`, 20, 15 * 60);
    } catch {
      return { error: LOGIN_RATE_LIMITED };
    }
  }
  // Always run scrypt, even for unknown/inactive accounts, to equalize response timing.
  const ok = await verifyPassword(password.data, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (!user || !user.isActive || !ok) {
    return { error: LOGIN_FAILED };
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
