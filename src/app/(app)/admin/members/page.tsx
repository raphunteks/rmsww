import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { MembersView, type MembersSearchParams } from "@/features/members/members-view";

export const metadata: Metadata = { title: "Semua Data Member" };

export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<MembersSearchParams> }) {
  const { supabase } = await requirePage("superadmin");
  const [settings, sp] = await Promise.all([getSettings(supabase), searchParams]);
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
      <MembersView supabase={supabase} searchParams={sp} admin pageSize={settings.pageSize} timezone={settings.timezone} basePath="/admin/members" />
    </>
  );
}
