import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/session";
import { getStaffPerformance } from "@/lib/server/stats";
import { listStaff } from "@/lib/server/staff";
import { PageHeader } from "@/components/layout/page-header";
import { CreateStaffDialog } from "@/features/staff/staff-forms";
import { StaffTable, type StaffTableRow } from "@/features/staff/staff-table";
import { formatDate, todayIn } from "@/lib/format";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Kelola Staff" };

export default async function StaffListPage() {
  const { access } = await requirePage("superadmin");
  const tz = await getViewerTimeZone();
  const to = todayIn(tz);
  const [staff, perf] = await Promise.all([listStaff(access), getStaffPerformance(access, `${to.slice(0, 8)}01`, to, tz)]);
  const perfById = new Map(perf.map((p) => [p.staffId, p]));
  const rows: StaffTableRow[] = staff.map((s) => ({
    id: s.id,
    fullName: s.fullName,
    username: s.username ?? null,
    email: s.email ?? null,
    role: s.role,
    isActive: s.isActive,
    createdLabel: formatDate(s.createdAt, tz),
    accepted: perfById.get(s.id)?.accepted ?? 0,
    activeOwned: perfById.get(s.id)?.activeOwned ?? 0,
  }));
  return (
    <>
      <PageHeader
        title="Kelola Staff"
        description="Buat akun, ubah data, role atau status, atur kata sandi, dan hapus akun. Tidak ada pendaftaran publik."
        actions={<CreateStaffDialog />}
      />
      <section className="overflow-hidden rounded-lg border border-border bg-surface">
        <StaffTable rows={rows} currentUserId={access.userId} />
      </section>
    </>
  );
}
