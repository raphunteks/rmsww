import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { UpdatePasswordForm } from "@/features/auth/forms";
import { getAccess } from "@/lib/auth/session";
import { RECOVERY_COOKIE, verifyRecoveryToken } from "@/lib/auth/recovery";

export const metadata: Metadata = { title: "Kata sandi baru" };

export default async function UpdatePasswordPage() {
  const access = await getAccess();
  const token = (await cookies()).get(RECOVERY_COOKIE)?.value;
  if (!access || !verifyRecoveryToken(token, access.userId)) redirect("/reset-password?error=link");
  return (
    <>
      <h1 className="text-2xl font-bold">Buat kata sandi baru</h1>
      <p className="mt-1.5 mb-8 text-muted">Setelah disimpan, gunakan kata sandi ini untuk masuk.</p>
      <UpdatePasswordForm />
    </>
  );
}
