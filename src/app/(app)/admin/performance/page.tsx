import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth/session";
import { getStaffPerformance, getTrend } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { LazyTrendChart } from "@/features/dashboard/trend-chart-lazy";
import { StaffBars } from "@/features/dashboard/staff-bars";
import { PeriodPicker } from "@/features/reports/period-picker";
import { resolvePeriod } from "@/features/reports/period";
import { formatDay, nf, tzLabel } from "@/lib/format";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Performa Staff" };

export default async function AdminPerformance({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const { access } = await requirePage("superadmin");
  const [tz, sp] = await Promise.all([getViewerTimeZone(), searchParams]);
  const p = resolvePeriod(sp, tz);
  const [perf, trend] = await Promise.all([getStaffPerformance(access, p.from, p.to, tz), getTrend(access, p.from, p.to, undefined, tz)]);
  return (
    <>
      <PageHeader title="Performa Staff" description={`${p.label}: ${formatDay(p.from)} – ${formatDay(p.to)} (${tzLabel(tz)}). Riwayat dihitung dari percobaan pengiriman; kepemilikan dari data aktif saat ini.`} />
      <div className="grid gap-6">
        <PeriodPicker period={p.key} from={p.from} to={p.to} />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Tren semua staff"><LazyTrendChart data={trend} /></Panel>
          <Panel title="Diterima per staff"><StaffBars rows={perf} limit={12} /></Panel>
        </div>
        <section className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Staff</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Diterima</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Duplikat</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Tidak valid</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Tingkat diterima</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Data aktif dimiliki</th>
                </tr>
              </thead>
              <tbody>
                {perf.map((r) => {
                  const total = r.accepted + r.duplicate + r.invalid;
                  return (
                    <tr key={r.staffId} className="border-t border-border">
                      <td className="px-5 py-3">
                        {r.deleted ? (
                          <span className="font-semibold text-muted">{r.fullName}</span>
                        ) : (
                          <>
                            <Link href={`/admin/staff/${r.staffId}`} className="font-semibold text-primary hover:underline">{r.fullName || r.email}</Link>{" "}
                            {!r.isActive && <Badge tone="danger">Nonaktif</Badge>}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tnum">{nf.format(r.accepted)}</td>
                      <td className="px-4 py-3 text-right tnum">{nf.format(r.duplicate)}</td>
                      <td className="px-4 py-3 text-right tnum">{nf.format(r.invalid)}</td>
                      <td className="px-4 py-3 text-right tnum">{total ? `${Math.round((r.accepted / total) * 100)}%` : "—"}</td>
                      <td className="px-4 py-3 text-right tnum">{nf.format(r.activeOwned)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
