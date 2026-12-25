import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Dashboard } from "@/features/dashboard/sections";

export const metadata: Metadata = { title: "Dashboard" };

export default async function StaffDashboard() {
  const { access } = await requirePage("staff");
  const tz = await getViewerTimeZone();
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
      <Dashboard access={access} tz={tz} staffId={access.userId} admin={false} />
    </>
  );
}
