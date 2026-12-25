import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth/session";
import { getStaffPerformance } from "@/lib/server/stats";
import { listStaff } from "@/lib/server/staff";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/panel";
import { CreateStaffDialog } from "@/features/staff/staff-forms";
import { formatDate, nf, todayIn } from "@/lib/format";
import { getViewerTimeZone } from "@/lib/server/viewer-tz";

export const metadata: Metadata = { title: "Kelola Staff" };

export default async function StaffListPage() {
  const { access } = await requirePage("superadmin");
  const tz = await getViewerTimeZone();
  const to = todayIn(tz);
  const [staff, perf] = await Promise.all([listStaff(access), getStaffPerformance(access, `${to.slice(0, 8)}01`, to, tz)]);
  const perfById = new Map(perf.map((p) => [p.staffId, p]));
  return (
    <>
      <PageHeader title="Kelola Staff" description="Buat akun, ubah role atau status, dan kirim reset kata sandi. Tidak ada pendaftaran publik." actions={<CreateStaffDialog />} />
      <section className="overflow-hidden rounded-lg border border-border bg-surface">
        {staff.length === 0 ? (
          <EmptyState title="Belum ada staff" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Nama</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Role</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Diterima bulan ini</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Data aktif dimiliki</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Dibuat</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => {
                  const p = perfById.get(s.id);
                  return (
                    <tr key={s.id} className="border-t border-border hover:bg-surface-2/60">
                      <td className="px-5 py-3">
                        <Link href={`/admin/staff/${s.id}`} className="font-semibold text-primary hover:underline">
                          {s.fullName || "(tanpa nama)"}
                        </Link>
                        <p className="text-xs text-muted">{s.email}</p>
                      </td>
                      <td className="px-4 py-3">{s.role === "superadmin" ? <Badge tone="primary">Superadmin</Badge> : <Badge>Staff</Badge>}</td>
                      <td className="px-4 py-3">{s.isActive ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge>}</td>
                      <td className="px-4 py-3 text-right tnum">{nf.format(p?.accepted ?? 0)}</td>
                      <td className="px-4 py-3 text-right tnum">{nf.format(p?.activeOwned ?? 0)}</td>
                      <td className="px-4 py-3 text-muted">{formatDate(s.createdAt, tz)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
