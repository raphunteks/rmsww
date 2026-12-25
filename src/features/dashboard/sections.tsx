import { Suspense } from "react";
import type { Access } from "@/lib/auth/session";
import { getDashboardStats, getStaffPerformance, getTrend } from "@/lib/server/stats";
import { listMembers } from "@/lib/server/referrals";
import { addDays, formatDay, nf, todayIn, tzLabel } from "@/lib/format";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { RevealGroup } from "@/components/motion/reveal-group";
import { CalendarDays, CalendarRange, CopyX, Database, Fingerprint, Link2, UsersRound } from "lucide-react";
import { CountUp } from "@/components/motion/count-up";
import { Delta, KpiCard, MiniBars, ResultRing, Sparkline } from "./kpi";
import { LazyTrendChart } from "./trend-chart-lazy";
import { RecentRecords } from "./recent-records";
import { StaffBars } from "./staff-bars";

type Ctx = { access: Access; tz: string; staffId?: string };

async function Band({ access, tz, staffId, admin }: Ctx & { admin: boolean }) {
  const today = todayIn(tz);
  const [s, trend] = await Promise.all([
    getDashboardStats(access, staffId, tz),
    getTrend(access, addDays(today, -13), today, staffId, tz),
  ]);
  const days = trend.map((t) => t.day);
  const accepted = trend.map((t) => t.accepted);
  const duplicates = trend.map((t) => t.duplicate);
  const yesterday = trend.at(-2)?.accepted ?? 0;
  const total14 = accepted.reduce((a, b) => a + b, 0);

  return (
    <RevealGroup className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <dl className="contents">
        {/* Tile utama: hari ini */}
        <div
          data-reveal
          className="relative overflow-hidden rounded-2xl border border-border bg-surface p-6 sm:col-span-2 xl:row-span-2 shadow-[0_1px_0_rgba(22,32,44,0.04),0_18px_40px_-24px_rgba(29,78,137,0.35)] dark:shadow-none"
        >
          <div aria-hidden className="kpi-dots pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(120%_80%_at_100%_0%,black,transparent_60%)]" />
          <span aria-hidden className="absolute top-0 left-6 h-[3px] w-10 rounded-b bg-marker" />
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span aria-hidden className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success/60 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2 rounded-full bg-success" />
              </span>
              Hari ini, {formatDay(today)}
            </p>
            <Delta today={s.acceptedToday} yesterday={yesterday} />
          </div>
          <div className="relative mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <div className="min-w-0">
              <dt className="text-sm text-muted">{admin ? "Diterima hari ini (semua staff)" : "Diterima hari ini"}</dt>
              <dd className="mt-1 text-5xl leading-none font-extrabold tracking-tight tnum md:text-6xl">
                <CountUp value={s.acceptedToday} />
              </dd>
              <div className="mt-6">
                <Sparkline
                  id={admin ? "adm-acc" : "stf-acc"}
                  values={accepted}
                  days={days}
                  height={admin ? 64 : 120}
                  label={`Diterima per hari, 14 hari terakhir: total ${total14}`}
                />
                <div className="mt-1.5 flex justify-between text-[11px] text-muted tnum">
                  <span>{days[0] ? formatDay(days[0]) : ""}</span>
                  <span>14 hari terakhir: {nf.format(total14)} diterima</span>
                </div>
              </div>
            </div>
            <ResultRing accepted={s.acceptedToday} duplicate={s.duplicateToday} invalid={s.invalidToday} />
          </div>
        </div>

        {admin ? (
          <>
            <KpiCard icon={Database} label="Data aktif" value={s.activeRecords} note={`${nf.format(s.deletedRecords)} dihapus (tetap tercadang)`} />
            <KpiCard icon={UsersRound} label="Staff aktif" value={s.activeStaff} tone="success" note="Akun staff yang bisa masuk" />
            <KpiCard icon={Fingerprint} label="UserID unik" value={s.uniqueUserIds} tone="marker" note="Dari data aktif" />
            <KpiCard icon={Link2} label="Referral unik" value={s.uniqueReferrals} tone="marker" note="Dari data aktif" />
          </>
        ) : (
          <>
            <KpiCard icon={Database} label="Data aktif saya" value={s.activeRecords} note="Yang saat ini menjadi milik Anda" />
            <KpiCard icon={CalendarRange} label="Minggu ini" value={s.acceptedWeek} tone="success" note="Diterima sejak Senin">
              <MiniBars values={accepted.slice(-7)} days={days.slice(-7)} label="Diterima per hari, 7 hari terakhir" />
            </KpiCard>
            <KpiCard icon={CalendarDays} label="Bulan ini" value={s.acceptedMonth} tone="marker" note="Diterima sejak tanggal 1" />
            <KpiCard icon={CopyX} label="Percobaan duplikat hari ini" value={s.duplicateToday} tone="danger" note={`${nf.format(s.duplicateMonth)} bulan ini`}>
              <Sparkline id="stf-dup" values={duplicates} days={days} tone="danger" height={32} label="Percobaan duplikat per hari, 14 hari terakhir" />
            </KpiCard>
          </>
        )}
      </dl>
    </RevealGroup>
  );
}

async function Trend({ access, tz, staffId, days }: Ctx & { days: number }) {
  const to = todayIn(tz);
  const data = await getTrend(access, addDays(to, -(days - 1)), to, staffId, tz);
  return <LazyTrendChart data={data} />;
}

async function Recent({ access, tz, inputHref }: Ctx & { inputHref: string }) {
  const page = await listMembers(access, { status: "active", pageSize: 8 });
  return <RecentRecords rows={page.rows} tz={tz} inputHref={inputHref} />;
}

async function Comparison({ access, tz }: Ctx) {
  const to = todayIn(tz);
  const rows = await getStaffPerformance(access, `${to.slice(0, 8)}01`, to, tz);
  return <StaffBars rows={rows} />;
}

const bandFallback = (
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <Skeleton className="h-[300px] rounded-2xl sm:col-span-2 xl:row-span-2 xl:h-auto" />
    {[0, 1, 2, 3].map((i) => (
      <Skeleton key={i} className="h-[142px] rounded-2xl" />
    ))}
  </div>
);
const blockFallback = <Skeleton className="h-72 w-full" />;

/** Independent sections stream in parallel (one Suspense boundary each). */
export function Dashboard({ access, tz, staffId, admin }: Ctx & { admin: boolean }) {
  const inputHref = admin ? "/admin/members/input" : "/staff/members/input";
  return (
    <div className="grid gap-6">
      <Suspense fallback={bandFallback}>
        <Band access={access} tz={tz} staffId={staffId} admin={admin} />
      </Suspense>
      <RevealGroup className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div data-reveal>
          <Panel title="Tren pengiriman" description={`${admin ? 30 : 14} hari terakhir, per hari (${tzLabel(tz)})`}>
            <Suspense fallback={blockFallback}>
              <Trend access={access} tz={tz} staffId={staffId} days={admin ? 30 : 14} />
            </Suspense>
          </Panel>
        </div>
        <div data-reveal>
          <Panel title={admin ? "Perbandingan staff" : "Data terbaru"} description={admin ? "Diterima bulan ini" : "8 data terakhir milik Anda"}>
            <Suspense fallback={blockFallback}>
              {admin ? <Comparison access={access} tz={tz} /> : <Recent access={access} tz={tz} inputHref={inputHref} />}
            </Suspense>
          </Panel>
        </div>
        {admin && (
          <div data-reveal className="xl:col-span-2">
            <Panel title="Data terbaru" description="8 data terakhir dari semua staff">
              <Suspense fallback={blockFallback}>
                <Recent access={access} tz={tz} inputHref={inputHref} />
              </Suspense>
            </Panel>
          </div>
        )}
      </RevealGroup>
    </div>
  );
}
