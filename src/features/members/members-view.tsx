import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import type { Access } from "@/lib/auth/session";
import { listMembers } from "@/lib/server/referrals";
import { listStaff } from "@/lib/server/staff";
import { MembersFilters } from "./members-filters";
import { MembersTable } from "./members-table";

export type { MembersSearchParams } from "./filters";
import { parseMemberFilters, type MembersSearchParams } from "./filters";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function MembersView({
  access,
  searchParams,
  admin,
  pageSize,
  timezone,
  basePath,
}: {
  access: Access;
  searchParams: MembersSearchParams;
  admin: boolean;
  pageSize: number;
  timezone: string;
  basePath: string;
}) {
  const filters = parseMemberFilters(searchParams, timezone);
  const cursor = one(searchParams.cursor);
  const stack = (one(searchParams.stack) ?? "").split(".").filter(Boolean).slice(-50);

  const [page, staff] = await Promise.all([
    listMembers(access, { ...filters, ownerId: admin ? filters.ownerId : undefined, cursor, pageSize }),
    admin ? listStaff(access) : Promise.resolve([]),
  ]);
  const owners = staff.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.fullName || s.username || s.email || "" }));
  const ownerFilter = staff.map((s) => ({ id: s.id, name: `${s.fullName || s.username || s.email || ""}${s.isActive ? "" : " (nonaktif)"}` }));

  const keep = new URLSearchParams();
  for (const k of ["q", "status", "from", "to", "owner"]) {
    const v = one(searchParams[k]);
    if (v) keep.set(k, v);
  }
  const href = (c?: string, s?: string[]) => {
    const p = new URLSearchParams(keep);
    if (c) p.set("cursor", c);
    if (s?.length) p.set("stack", s.join("."));
    const qs = p.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const nextHref = page.nextCursor ? href(page.nextCursor, [...stack, cursor ?? "0"]) : null;
  const prevCursor = stack[stack.length - 1];
  const prevHref = cursor ? href(prevCursor && prevCursor !== "0" ? prevCursor : undefined, stack.slice(0, -1)) : null;

  const exportBase = `/api/admin/reports/export?type=members&${keep.toString()}`;

  return (
    <div className="grid gap-5">
      <Panel bodyClassName="p-4 sm:p-5">
        <MembersFilters owners={admin ? ownerFilter : undefined} />
      </Panel>
      <section className="overflow-hidden rounded-lg border border-border bg-surface" aria-label="Daftar data member">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
          <p className="text-sm text-muted">
            {page.rows.length ? `Menampilkan ${page.rows.length} data, terbaru lebih dulu.` : "Tidak ada data."}
          </p>
          {admin && (
            <div className="flex gap-2">
              <Button asChild variant="secondary" size="sm">
                <a href={`${exportBase}&format=csv`} download>
                  <Download /> CSV
                </a>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <a href={`${exportBase}&format=xlsx`} download>
                  <Download /> XLSX
                </a>
              </Button>
            </div>
          )}
        </div>
        <MembersTable
          // Remount on every page/filter change so the bulk selection starts empty.
          key={`${keep.toString()}|${cursor ?? ""}`}
          rows={page.rows}
          admin={admin}
          timezone={timezone}
          owners={owners}
          statusFilter={filters.status}
        />
        {(prevHref || nextHref) && (
          <nav aria-label="Halaman" className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
            {prevHref ? (
              <Button asChild variant="secondary" size="sm">
                <Link href={prevHref} scroll={false}>
                  <ChevronLeft /> Sebelumnya
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {nextHref && (
              <Button asChild variant="secondary" size="sm">
                <Link href={nextHref} scroll={false}>
                  Berikutnya <ChevronRight />
                </Link>
              </Button>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
