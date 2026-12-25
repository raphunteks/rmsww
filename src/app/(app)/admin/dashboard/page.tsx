import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Dashboard } from "@/features/dashboard/sections";

export const metadata: Metadata = { title: "Dashboard Superadmin" };

export default async function AdminDashboard() {
  const { access } = await requirePage("superadmin");
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="Dashboard" description="Kondisi register hari ini di seluruh staff." />
      <Dashboard access={access} tz={settings.timezone} admin />
    </>
  );
}
