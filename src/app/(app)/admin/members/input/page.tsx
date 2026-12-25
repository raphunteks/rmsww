import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { ReferralEntry } from "@/features/referrals/referral-entry";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Input Member" };

export default async function InputMemberPage() {
  const { access } = await requirePage("superadmin");
  const [settings, tz] = await Promise.all([getSettings(), getViewerTimeZone()]);
  return (
    <>
      <PageHeader
        title="Input Member"
        description="Pasangan UserID + Referral hanya bisa tercatat sekali di seluruh sistem. Nomor HP boleh sama di beberapa data."
      />
      <ReferralEntry inputBy={access.fullName || access.email} bulkLimit={settings.bulkLimit} timezone={tz} />
    </>
  );
}
