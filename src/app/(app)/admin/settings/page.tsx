import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { SettingsForm } from "@/features/settings/settings-form";

export const metadata: Metadata = { title: "Pengaturan" };

export default async function SettingsPage() {
  const { supabase } = await requirePage("superadmin");
  const settings = await getSettings(supabase);
  return (
    <>
      <PageHeader title="Pengaturan" description="Setiap perubahan dicatat di log audit." />
      <Panel><SettingsForm initial={settings} /></Panel>
    </>
  );
}
