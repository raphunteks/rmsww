import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { MembersView, type MembersSearchParams } from "@/features/members/members-view";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Data Member Saya" };

export default async function StaffMembersPage({ searchParams }: { searchParams: Promise<MembersSearchParams> }) {
  const { access } = await requirePage("staff");
  const [settings, sp, tz] = await Promise.all([getSettings(), searchParams, getViewerTimeZone()]);
  return (
    <>
      <PageHeader
        title="Data Member Saya"
        description="Data yang saat ini menjadi milik Anda. Data yang dipindahkan Superadmin ke akun Anda juga muncul di sini."
        actions={
          <Button asChild>
            <Link href="/staff/members/input">
              <PenLine /> Input member
            </Link>
          </Button>
        }
      />
      <MembersView access={access} searchParams={sp} admin={false} pageSize={settings.pageSize} timezone={tz} basePath="/staff/members" />
    </>
  );
}
