import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getSettings } from "@/lib/server/stats";
import { listAudit } from "@/lib/server/audit";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { AuditList } from "@/features/audit/audit-list";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Log Audit" };

const GROUPS = [
  ["", "Semua tindakan"],
  ["referral.", "Data member"],
  ["staff.", "Akun staff"],
  ["settings.", "Pengaturan"],
  ["export.", "Ekspor"],
  ["profile.", "Profil"],
] as const;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; before?: string }> }) {
  const { access } = await requirePage("superadmin");
  const [settings, sp, tz] = await Promise.all([getSettings(), searchParams, getViewerTimeZone()]);
  const action = GROUPS.some(([v]) => v === sp.action) ? sp.action : undefined;
  const before = sp.before && /^\d+$/.test(sp.before) ? Number(sp.before) : undefined;
  const { rows, nextBefore } = await listAudit(access, { action, before, pageSize: settings.pageSize });
  return (
    <>
      <PageHeader title="Log Audit" description="Catatan permanen setiap perubahan administratif. Tidak dapat diubah atau dihapus." />
      <Panel bodyClassName="p-0">
        <form className="flex flex-wrap items-end gap-3 border-b border-border p-4 sm:p-5">
          <div className="grid w-56 gap-1.5">
            <Label htmlFor="action">Jenis tindakan</Label>
            <NativeSelect id="action" name="action" defaultValue={action ?? ""}>
              {GROUPS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit" variant="secondary">Terapkan</Button>
        </form>
        <AuditList rows={rows} tz={tz} />
        {nextBefore && (
          <div className="flex justify-end border-t border-border px-5 py-3">
            <Button asChild variant="secondary" size="sm">
              <Link href={`/admin/audit-logs?${new URLSearchParams({ ...(action ? { action } : {}), before: String(nextBefore) })}`}>
                Lebih lama <ChevronRight />
              </Link>
            </Button>
          </div>
        )}
      </Panel>
    </>
  );
}
