import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Dashboard } from "@/features/dashboard/sections";

export const metadata: Metadata = { title: "Dashboard" };

export default async function StaffDashboard() {
  const { access, supabase } = await requirePage("staff");
  const settings = await getSettings(supabase);
  return (
    <>
      <PageHeader
        title={`Halo, ${access.fullName.split(" ")[0] || "Staff"}`}
        description="Ringkasan data yang Anda input dan miliki."
        actions={
          <Button asChild>
            <Link href="/staff/members/input">
              <PenLine /> Input member
            </Link>
          </Button>
        }
      />
      <Dashboard supabase={supabase} tz={settings.timezone} staffId={access.userId} admin={false} />
    </>
  );
}
