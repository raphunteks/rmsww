"use client";
import { useMemo, useState } from "react";
import { tableFeatures, useTable, type ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/panel";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MemberRow } from "@/lib/server/referrals";
import { MemberActions } from "./member-actions";
import { MemberSelectBox, MembersBulkBar } from "./members-bulk";

const features = tableFeatures({});

interface SelectionApi {
  isSelected: (id: string) => boolean;
  toggle: (id: string, on: boolean) => void;
  allSelected: boolean;
  someSelected: boolean;
  toggleAll: (on: boolean) => void;
}

function buildColumns(
  admin: boolean,
  tz: string,
  owners: { id: string; name: string }[],
  sel: SelectionApi | null,
): ColumnDef<typeof features, MemberRow>[] {
  const cols: ColumnDef<typeof features, MemberRow>[] = [];
  if (sel) {
    cols.push({
      id: "select",
      header: () => (
        <MemberSelectBox label="Pilih semua data di halaman ini" checked={sel.allSelected} indeterminate={sel.someSelected} onChange={sel.toggleAll} />
      ),
      cell: (i) => (
        <MemberSelectBox
          label={`Pilih ${i.row.original.userId} ${i.row.original.referral}`}
          checked={sel.isSelected(i.row.original.id)}
          onChange={(on) => sel.toggle(i.row.original.id, on)}
        />
      ),
    });
  }
  cols.push(
    { accessorKey: "userId", header: "UserID", cell: (i) => <span className="font-semibold">{i.getValue<string>()}</span> },
    { accessorKey: "phoneNumber", header: "Nomor HP", cell: (i) => <span className="tnum">{i.getValue<string>()}</span> },
    { accessorKey: "referral", header: "Referral" },
    { accessorKey: "createdByLabel", header: "Diinput oleh" },
  );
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
  statusFilter = "active",
}: {
  rows: MemberRow[];
  admin: boolean;
  timezone: string;
  owners?: { id: string; name: string }[];
  /** Current status filter; restoring in bulk is offered only when deleted rows can be listed. */
  statusFilter?: "active" | "deleted" | "all";
}) {
  // Selection is Superadmin-only. The parent remounts this component (key) when the page or filters
  // change, so the selection always starts empty for a new result set.
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const rowIds = useMemo(() => rows.map((r) => r.id), [rows]);
  // Derived against the latest rows: ids that vanished after a refresh drop out automatically.
  const selected = useMemo(() => new Set(rowIds.filter((id) => picked.has(id))), [rowIds, picked]);
  const allSelected = rowIds.length > 0 && selected.size === rowIds.length;
  const someSelected = selected.size > 0 && !allSelected;

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggleAll = (on: boolean) => setPicked(on ? new Set(rowIds) : new Set());

  const sel: SelectionApi | null = admin ? { isSelected: (id) => selected.has(id), toggle, allSelected, someSelected, toggleAll } : null;
  const table = useTable({ features, columns: buildColumns(admin, timezone, owners, sel), data: rows, getRowId: (r) => r.id });

  if (!rows.length) {
    return <EmptyState title="Belum ada data yang cocok">Ubah filter pencarian, atau input data member baru.</EmptyState>;
  }

  const selectedRows = rows.filter((r) => selected.has(r.id));

  return (
    <>
      {admin ? (
        <MembersBulkBar
          selectedRows={selectedRows}
          allowRestore={statusFilter !== "active"}
          onClear={() => setPicked(new Set())}
          onDone={(ids) =>
            setPicked((prev) => {
              const next = new Set(prev);
              ids.forEach((id) => next.delete(id));
              return next;
            })
          }
          onFailed={() => setPicked((prev) => new Set([...prev].filter((id) => rowIds.includes(id))))}
        />
      ) : null}
      {/* Desktop / tablet: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-left text-xs text-muted">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th key={h.id} scope="col" className={cn("px-4 py-3 font-semibold first:pl-5", h.column.id === "select" && "w-12 py-2 pr-1")}>
                    {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className={cn("border-t border-border hover:bg-surface-2/60", selected.has(row.id) && "bg-primary-soft/50")}>
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={cn("px-4 py-3 first:pl-5", cell.column.id === "select" && "py-2 pr-1 align-middle")}>
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Mobile: stacked register entries, designed rather than a squeezed table */}
      <div className="md:hidden">
        {admin ? (
          <div className="flex items-center gap-3 border-b border-border bg-surface-2 px-4 py-1.5 text-xs font-semibold text-muted">
            <MemberSelectBox label="Pilih semua data di halaman ini" checked={allSelected} indeterminate={someSelected} onChange={toggleAll} />
            <span aria-hidden>Pilih semua</span>
          </div>
        ) : null}
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className={cn("flex items-start gap-3 px-4 py-3.5", selected.has(r.id) && "bg-primary-soft/50")}>
              {admin ? (
                <div className="pt-1">
                  <MemberSelectBox label={`Pilih ${r.userId} ${r.referral}`} checked={selected.has(r.id)} onChange={(on) => toggle(r.id, on)} />
                </div>
              ) : null}
              <div className="grid min-w-0 flex-1 gap-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.userId}</p>
                    <p className="truncate text-sm text-muted">Referral {r.referral}</p>
                  </div>
                  {admin ? (
                    <div className="flex items-center gap-2">
                      {r.status === "deleted" ? <Badge tone="danger">Dihapus</Badge> : null}
                      <MemberActions row={r} owners={owners} />
                    </div>
                  ) : r.status === "active" ? (
                    <Badge tone="success">Aktif</Badge>
                  ) : (
                    <Badge tone="danger">Dihapus</Badge>
                  )}
                </div>
                <p className="text-sm tnum">{r.phoneNumber}</p>
                <p className="text-xs text-muted">
                  Diinput oleh {r.createdByLabel} · {formatDateTime(r.createdAt, timezone)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
