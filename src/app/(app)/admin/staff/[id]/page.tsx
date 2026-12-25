import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requirePage } from "@/lib/auth/session";
import { getDashboardStats, getTrend } from "@/lib/server/stats";
import { getStaff } from "@/lib/server/staff";
import { listAudit } from "@/lib/server/audit";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { EditStaffForm } from "@/features/staff/staff-forms";
import { LedgerBand } from "@/features/dashboard/ledger-band";
import { LazyTrendChart } from "@/features/dashboard/trend-chart-lazy";
import { AuditList } from "@/features/audit/audit-list";
import { addDays, todayIn, tzLabel } from "@/lib/format";
import { uuidRe } from "@/lib/server/http";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Detail Staff" };

export default async function StaffDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidRe.test(id)) notFound();
  const { access } = await requirePage("superadmin");
  const tz = await getViewerTimeZone();
  const to = todayIn(tz);
  const [staff, stats, trend, audit] = await Promise.all([
    getStaff(access, id),
    getDashboardStats(access, id, tz),
    getTrend(access, addDays(to, -29), to, id, tz),
    listAudit(access, { actorOrEntity: id, pageSize: 15 }),
  ]);
  if (!staff) notFound();
  return (
    <>
      <Link href="/admin/staff" className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline">
        <ChevronLeft className="size-4" /> Semua staff
      </Link>
      <PageHeader
        title={staff.fullName || staff.username || staff.email || "(tanpa nama)"}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {staff.username ? (
              <span>
                UserID <span className="font-semibold text-foreground">{staff.username}</span>
              </span>
            ) : (
              <span>Belum ada UserID</span>
            )}
            {staff.email ? <span>· {staff.email}</span> : null}
            {staff.role === "superadmin" ? <Badge tone="primary">Superadmin</Badge> : <Badge>Staff</Badge>}
            {staff.isActive ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge>}
          </span>
        }
      />
      <div className="grid gap-6">
        <LedgerBand
          items={[
            { label: "Data aktif dimiliki", value: stats.activeRecords },
            { label: "Diterima hari ini", value: stats.acceptedToday, marker: true },
            { label: "Minggu ini", value: stats.acceptedWeek },
            { label: "Bulan ini", value: stats.acceptedMonth },
            { label: "Duplikat bulan ini", value: stats.duplicateMonth },
          ]}
        />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Panel title="Akun">
            <EditStaffForm staff={{ id: staff.id, fullName: staff.fullName, username: staff.username ?? null, email: staff.email ?? null, role: staff.role, isActive: staff.isActive }} isSelf={staff.id === access.userId} />
          </Panel>
          <Panel title="Tren 30 hari" description={`Percobaan pengiriman per hari (${tzLabel(tz)})`}>
            <LazyTrendChart data={trend} />
          </Panel>
        </div>
        <Panel title="Riwayat" description="Tindakan oleh atau terhadap akun ini" bodyClassName="p-0">
          <AuditList rows={audit.rows} tz={tz} />
        </Panel>
      </div>
    </>
  );
}
