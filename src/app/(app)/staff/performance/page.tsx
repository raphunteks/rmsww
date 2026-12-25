import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { getDashboardStats, getSettings, getStaffPerformance, getTrend } from "@/lib/server/stats";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { LedgerBand } from "@/features/dashboard/ledger-band";
import { LazyTrendChart } from "@/features/dashboard/trend-chart-lazy";
import { PeriodPicker } from "@/features/reports/period-picker";
import { resolvePeriod } from "@/features/reports/period";
import { formatDay } from "@/lib/format";

export const metadata: Metadata = { title: "Performa Saya" };

export default async function MyPerformance({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const { access, supabase } = await requirePage("staff");
  const [settings, sp] = await Promise.all([getSettings(supabase), searchParams]);
  const p = resolvePeriod(sp, settings.timezone);
  const [perf, trend, stats] = await Promise.all([
    getStaffPerformance(supabase, p.from, p.to),
    getTrend(supabase, p.from, p.to, access.userId),
    getDashboardStats(supabase, access.userId),
  ]);
  const me = perf.find((x) => x.staffId === access.userId);
  const attempts = (me?.accepted ?? 0) + (me?.duplicate ?? 0) + (me?.invalid ?? 0);
  const rate = attempts ? Math.round(((me?.accepted ?? 0) / attempts) * 100) : 0;
  return (
    <>
      <PageHeader title="Performa Saya" description={`${p.label}: ${formatDay(p.from)} – ${formatDay(p.to)} (WITA).`} />
      <div className="grid gap-6">
        <PeriodPicker period={p.key} from={p.from} to={p.to} />
        <LedgerBand
          items={[
            { label: "Diterima", value: me?.accepted ?? 0, marker: true },
            { label: "Percobaan duplikat", value: me?.duplicate ?? 0 },
            { label: "Tidak valid", value: me?.invalid ?? 0 },
            { label: "Tingkat diterima (%)", value: rate, note: `${attempts} percobaan` },
            { label: "Data aktif dimiliki", value: stats.activeRecords },
          ]}
        />
        <Panel title="Tren harian">
          <LazyTrendChart data={trend} />
        </Panel>
      </div>
    </>
  );
}
