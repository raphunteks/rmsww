import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UpdatePasswordForm } from "@/features/auth/forms";
import { getSupabase } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Kata sandi baru" };

export default async function UpdatePasswordPage() {
  const supabase = await getSupabase();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/reset-password?error=link");
  return (
    <>
      <h1 className="text-2xl font-bold">Buat kata sandi baru</h1>
      <p className="mt-1.5 mb-8 text-muted">Setelah disimpan, gunakan kata sandi ini untuk masuk.</p>
      <UpdatePasswordForm />
    </>
  );
}
