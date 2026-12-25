import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { Dashboard } from "@/features/dashboard/sections";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Dashboard Superadmin" };

export default async function AdminDashboard() {
  const { access } = await requirePage("superadmin");
  const tz = await getViewerTimeZone();
  return (
    <>
      <PageHeader title="Dashboard" description="Kondisi register hari ini di seluruh staff." />
      <Dashboard access={access} tz={tz} admin />
    </>
  );
}
