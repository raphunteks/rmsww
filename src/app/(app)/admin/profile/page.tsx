import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { NameForm, PasswordForm } from "@/features/profile/profile-forms";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const { access } = await requirePage("superadmin");
  return (
    <>
      <PageHeader title="Profil" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Data akun"><NameForm initial={access.fullName} email={access.email} role={access.role === "superadmin" ? "Superadmin" : "Staff"} /></Panel>
        <Panel title="Kata sandi"><PasswordForm /></Panel>
      </div>
    </>
  );
}
