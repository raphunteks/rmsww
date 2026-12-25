import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { backupConfig, maskEmail } from "@/lib/server/backup/config";
import { getBackupMeta } from "@/lib/server/backup/monitor";
import { getUsage } from "@/lib/server/backup/usage";
import { alertLevels } from "@/lib/server/backup/levels";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";
import { BackupView } from "@/features/backup/backup-view";

export const metadata: Metadata = { title: "Backup" };
export const dynamic = "force-dynamic";

export default async function BackupPage() {
  await requirePage("superadmin");
  const [usage, meta, tz] = await Promise.all([getUsage(), getBackupMeta(), getViewerTimeZone()]);
  const threshold = backupConfig.thresholdPercent;
  return (
    <>
      <PageHeader
        title="Backup & Pemakaian"
        description="Pantau pemakaian Upstash Redis. Saat mendekati batas, backup lengkap dikirim otomatis ke email Superadmin. File backup bisa diunggah lagi untuk memulihkan data."
      />
      <BackupView
        tz={tz}
        usage={usage}
        meta={meta}
        config={{
          recipients: backupConfig.recipients.map(maskEmail),
          smtpReady: Boolean(backupConfig.smtp),
          mailReady: backupConfig.mailReady,
          usageApiReady: Boolean(backupConfig.upstashApi),
          cronReady: Boolean(backupConfig.cronSecret),
          encrypted: Boolean(backupConfig.encryptionKey),
          threshold,
          levels: alertLevels(threshold),
          intervalDays: backupConfig.intervalDays,
        }}
      />
    </>
  );
}
