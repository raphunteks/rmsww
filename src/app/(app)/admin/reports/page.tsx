import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getStaffPerformance, getTrend } from "@/lib/server/stats";
import { listStaff } from "@/lib/server/staff";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { LedgerBand } from "@/features/dashboard/ledger-band";
import { LazyTrendChart } from "@/features/dashboard/trend-chart-lazy";
import { PeriodPicker } from "@/features/reports/period-picker";
import { resolvePeriod } from "@/features/reports/period";
import { formatDay, tzLabel } from "@/lib/format";
import { uuidRe } from "@/lib/server/http";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Laporan" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; staff?: string }> }) {
  const { access } = await requirePage("superadmin");
  const [tz, sp] = await Promise.all([getViewerTimeZone(), searchParams]);
  const p = resolvePeriod(sp, tz);
  const staffId = sp.staff && uuidRe.test(sp.staff) ? sp.staff : undefined;
  const [trend, perf, staff] = await Promise.all([
    getTrend(access, p.from, p.to, staffId, tz),
    getStaffPerformance(access, p.from, p.to, tz),
    listStaff(access),
  ]);
  const totals = trend.reduce((a, t) => ({ accepted: a.accepted + t.accepted, duplicate: a.duplicate + t.duplicate, invalid: a.invalid + t.invalid }), { accepted: 0, duplicate: 0, invalid: 0 });
  const qs = new URLSearchParams({ from: p.from, to: p.to, ...(staffId ? { staff: staffId } : {}) });
  const membersQs = new URLSearchParams({ from: p.from, to: p.to, status: "all", ...(staffId ? { owner: staffId } : {}) });
  const activeOwned = staffId ? (perf.find((x) => x.staffId === staffId)?.activeOwned ?? 0) : perf.reduce((a, x) => a + x.activeOwned, 0);
  return (
    <>
      <PageHeader title="Laporan" description={`${p.label}: ${formatDay(p.from)} – ${formatDay(p.to)} (${tzLabel(tz)}).`} />
      <div className="grid gap-6">
        <Panel bodyClassName="p-4 sm:p-5">
          <PeriodPicker period={p.key} from={p.from} to={p.to} staff={staffId} staffOptions={staff.map((s) => ({ id: s.id, name: s.fullName || s.username || s.email || "" }))} />
        </Panel>
        <LedgerBand
          items={[
            { label: "Diterima", value: totals.accepted, marker: true },
            { label: "Percobaan duplikat", value: totals.duplicate },
            { label: "Tidak valid", value: totals.invalid },
            { label: "Data aktif dimiliki", value: activeOwned, note: "Kondisi saat ini" },
          ]}
        />
        <Panel title="Tren harian"><LazyTrendChart data={trend} /></Panel>
        <Panel title="Ekspor" description="Nilai yang diawali =, +, -, @ diamankan dari formula spreadsheet. Nomor HP disimpan sebagai teks di XLSX.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <p className="font-semibold">Ringkasan periode</p>
              <p className="text-sm text-muted">Tren harian dan rekap per staff.</p>
              <div className="flex gap-2">
                <Button asChild variant="secondary" size="sm"><a href={`/api/admin/reports/export?type=summary&format=csv&${qs}`} download><Download /> CSV</a></Button>
                <Button asChild variant="secondary" size="sm"><a href={`/api/admin/reports/export?type=summary&format=xlsx&${qs}`} download><Download /> XLSX</a></Button>
              </div>
            </div>
            <div className="grid gap-2">
              <p className="font-semibold">Data member pada periode ini</p>
              <p className="text-sm text-muted">Termasuk data yang dihapus, dengan kolom status.</p>
              <div className="flex gap-2">
                <Button asChild variant="secondary" size="sm"><a href={`/api/admin/reports/export?type=members&format=csv&${membersQs}`} download><Download /> CSV</a></Button>
                <Button asChild variant="secondary" size="sm"><a href={`/api/admin/reports/export?type=members&format=xlsx&${membersQs}`} download><Download /> XLSX</a></Button>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}
