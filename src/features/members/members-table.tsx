"use client";
import { tableFeatures, useTable, type ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/panel";
import { formatDateTime } from "@/lib/format";
import type { MemberRow } from "@/lib/server/referrals";
import { MemberActions } from "./member-actions";

const features = tableFeatures({});

function buildColumns(admin: boolean, tz: string, owners: { id: string; name: string }[]): ColumnDef<typeof features, MemberRow>[] {
  const cols: ColumnDef<typeof features, MemberRow>[] = [
    { accessorKey: "userId", header: "UserID", cell: (i) => <span className="font-semibold">{i.getValue<string>()}</span> },
    { accessorKey: "phoneNumber", header: "Nomor HP", cell: (i) => <span className="tnum">{i.getValue<string>()}</span> },
    { accessorKey: "referral", header: "Referral" },
    { accessorKey: "createdByLabel", header: "Diinput oleh" },
  ];
  if (admin) cols.push({ accessorKey: "ownerName", header: "Pemilik", cell: (i) => i.getValue<string | null>() ?? "—" });
  cols.push(
    {
      accessorKey: "status",
      header: "Status",
      cell: (i) => (i.getValue<string>() === "active" ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Dihapus</Badge>),
    },
    { accessorKey: "createdAt", header: "Dibuat", cell: (i) => <span className="whitespace-nowrap text-muted tnum">{formatDateTime(i.getValue<string>(), tz)}</span> },
  );
  if (admin) cols.push({ id: "actions", header: () => <span className="sr-only">Aksi</span>, cell: (i) => <MemberActions row={i.row.original} owners={owners} /> });
  return cols;
}

export function MembersTable({
  rows,
  admin,
  timezone,
  owners = [],
}: {
  rows: MemberRow[];
  admin: boolean;
  timezone: string;
  owners?: { id: string; name: string }[];
}) {
  const table = useTable({ features, columns: buildColumns(admin, timezone, owners), data: rows, getRowId: (r) => r.id });

  if (!rows.length) {
    return <EmptyState title="Belum ada data yang cocok">Ubah filter pencarian, atau input data member baru.</EmptyState>;
  }

  return (
    <>
      {/* Desktop / tablet: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-left text-xs text-muted">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th key={h.id} scope="col" className="px-4 py-3 font-semibold first:pl-5">
                    {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="border-t border-border hover:bg-surface-2/60">
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3 first:pl-5">
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Mobile: stacked register entries, designed rather than a squeezed table */}
      <ul className="divide-y divide-border md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1.5 px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{r.userId}</p>
                <p className="truncate text-sm text-muted">Referral {r.referral}</p>
              </div>
              {admin ? <MemberActions row={r} owners={owners} /> : r.status === "active" ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Dihapus</Badge>}
            </div>
            <p className="text-sm tnum">{r.phoneNumber}</p>
            <p className="text-xs text-muted">
              Diinput oleh {r.createdByLabel} · {formatDateTime(r.createdAt, timezone)}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
