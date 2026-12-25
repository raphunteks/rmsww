import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/forms";
import { getAccess, homeFor } from "@/lib/auth/session";
import { MESSAGES } from "@/lib/errors";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const access = await getAccess().catch(() => null);
  if (access?.isActive) redirect(homeFor(access.role));
  return (
    <>
      <h1 className="text-2xl font-bold">Masuk ke RMS</h1>
      <p className="mt-1.5 mb-8 text-muted">Gunakan akun yang dibuat oleh Superadmin.</p>
      <LoginForm next={sp.next} notice={sp.error === "inactive" ? MESSAGES.ACCOUNT_INACTIVE : undefined} />
    </>
  );
}
