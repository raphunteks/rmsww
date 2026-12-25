import { Suspense } from "react";
import type { ServerSupabase } from "@/lib/supabase/server";
import { getDashboardStats, getStaffPerformance, getTrend } from "@/lib/server/stats";
import { listMembers } from "@/lib/server/referrals";
import { addDays, todayIn } from "@/lib/format";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { RevealGroup } from "@/components/motion/reveal-group";
import { LedgerBand, type LedgerItem } from "./ledger-band";
import { LazyTrendChart } from "./trend-chart-lazy";
import { RecentRecords } from "./recent-records";
import { StaffBars } from "./staff-bars";

type Ctx = { supabase: ServerSupabase; tz: string; staffId?: string };

async function Band({ supabase, staffId, admin }: Ctx & { admin: boolean }) {
  const s = await getDashboardStats(supabase, staffId);
  const items: LedgerItem[] = admin
    ? [
        { label: "Data aktif", value: s.activeRecords, note: `${s.deletedRecords} dihapus (tetap tercadang)` },
        { label: "UserID unik", value: s.uniqueUserIds },
        { label: "Referral unik", value: s.uniqueReferrals },
        { label: "Staff aktif", value: s.activeStaff },
        { label: "Diterima hari ini", value: s.acceptedToday, marker: true },
        { label: "Duplikat hari ini", value: s.duplicateToday, note: `${s.invalidToday} tidak valid` },
      ]
    : [
        { label: "Data aktif saya", value: s.activeRecords },
        { label: "Diterima hari ini", value: s.acceptedToday, marker: true },
        { label: "Minggu ini", value: s.acceptedWeek },
        { label: "Bulan ini", value: s.acceptedMonth },
        { label: "Percobaan duplikat hari ini", value: s.duplicateToday, note: `${s.duplicateMonth} bulan ini` },
      ];
  return <LedgerBand items={items} />;
}

async function Trend({ supabase, tz, staffId, days }: Ctx & { days: number }) {
  const to = todayIn(tz);
  const data = await getTrend(supabase, addDays(to, -(days - 1)), to, staffId);
  return <LazyTrendChart data={data} />;
}

async function Recent({ supabase, tz, inputHref }: Ctx & { inputHref: string }) {
  const page = await listMembers(supabase, { status: "active", pageSize: 8 });
  return <RecentRecords rows={page.rows} tz={tz} inputHref={inputHref} />;
}

async function Comparison({ supabase, tz }: Ctx) {
  const to = todayIn(tz);
  const rows = await getStaffPerformance(supabase, `${to.slice(0, 8)}01`, to);
  return <StaffBars rows={rows} />;
}

const bandFallback = <Skeleton className="h-[106px] w-full" />;
const blockFallback = <Skeleton className="h-72 w-full" />;

/** Independent sections stream in parallel (one Suspense boundary each). */
export function Dashboard({ supabase, tz, staffId, admin }: Ctx & { admin: boolean }) {
  const inputHref = admin ? "/admin/members/input" : "/staff/members/input";
  return (
    <div className="grid gap-6">
      <Suspense fallback={bandFallback}>
        <Band supabase={supabase} tz={tz} staffId={staffId} admin={admin} />
      </Suspense>
      <RevealGroup className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div data-reveal>
          <Panel title="Tren pengiriman" description={`${admin ? 30 : 14} hari terakhir, per hari (WITA)`}>
            <Suspense fallback={blockFallback}>
              <Trend supabase={supabase} tz={tz} staffId={staffId} days={admin ? 30 : 14} />
            </Suspense>
          </Panel>
        </div>
        <div data-reveal>
          <Panel title={admin ? "Perbandingan staff" : "Data terbaru"} description={admin ? "Diterima bulan ini" : "8 data terakhir milik Anda"}>
            <Suspense fallback={blockFallback}>
              {admin ? <Comparison supabase={supabase} tz={tz} /> : <Recent supabase={supabase} tz={tz} inputHref={inputHref} />}
            </Suspense>
          </Panel>
        </div>
        {admin && (
          <div data-reveal className="xl:col-span-2">
            <Panel title="Data terbaru" description="8 data terakhir dari semua staff">
              <Suspense fallback={blockFallback}>
                <Recent supabase={supabase} tz={tz} inputHref={inputHref} />
              </Suspense>
            </Panel>
          </div>
        )}
      </RevealGroup>
    </div>
  );
}
