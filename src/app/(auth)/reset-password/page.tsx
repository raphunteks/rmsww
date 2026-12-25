import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetRequestForm } from "@/features/auth/forms";
import { getAccess, homeFor } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Atur ulang kata sandi" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const access = await getAccess().catch(() => null);
  if (access?.isActive) redirect(homeFor(access.role));
  return (
    <>
      <h1 className="text-2xl font-bold">Atur ulang kata sandi</h1>
      <p className="mt-1.5 mb-8 text-muted">Masukkan email akun Anda.</p>
      <ResetRequestForm notice={sp.error === "link" ? "Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru di bawah." : undefined} />
    </>
  );
}
