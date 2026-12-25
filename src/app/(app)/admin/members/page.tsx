import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { MembersView, type MembersSearchParams } from "@/features/members/members-view";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Semua Data Member" };

export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<MembersSearchParams> }) {
  const { access } = await requirePage("superadmin");
  const [settings, sp, tz] = await Promise.all([getSettings(), searchParams, getViewerTimeZone()]);
  return (
    <>
      <PageHeader
        title="Semua Data Member"
        description="Seluruh data dari semua staff. Ubah, hapus, pulihkan, atau pindahkan pemilik dari menu di tiap baris."
        actions={
          <Button asChild>
            <Link href="/admin/members/input">
              <PenLine /> Input member
            </Link>
          </Button>
        }
      />
      <MembersView access={access} searchParams={sp} admin pageSize={settings.pageSize} timezone={tz} basePath="/admin/members" />
    </>
  );
}
