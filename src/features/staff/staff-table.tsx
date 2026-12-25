"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, KeyRound, Link2, MoreHorizontal, Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/panel";
import { nf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteStaffAction, setStaffActiveAction } from "./actions";
import { EditStaffDialog, ResetLinkDialog, SetPasswordDialog, staffName, type StaffSummary } from "./staff-forms";

export interface StaffTableRow extends StaffSummary {
  /** Creation date, already formatted in the viewer's time zone. */
  createdLabel: string;
  /** Accepted submissions this month. */
  accepted: number;
  /** Active member records currently owned. */
  activeOwned: number;
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function RoleBadge({ role }: { role: StaffSummary["role"] }) {
  return role === "superadmin" ? <Badge tone="primary">Superadmin</Badge> : <Badge>Staff</Badge>;
}

function StatusBadge({ active }: { active: boolean }) {
  return active ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge>;
}

/** Native checkbox inside a 44px tap target. */
function SelectBox({
  label,
  checked,
  indeterminate = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="-m-2.5 inline-flex size-11 cursor-pointer items-center justify-center rounded-md hover:bg-surface-2">
      <input
        type="checkbox"
        aria-label={label}
        className="size-[18px] cursor-pointer accent-primary"
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function NameCell({ row, isSelf }: { row: StaffTableRow; isSelf: boolean }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <Link href={`/admin/staff/${row.id}`} className="truncate font-semibold text-primary hover:underline">
          {staffName(row)}
        </Link>
        {isSelf ? <Badge tone="marker">Anda</Badge> : null}
      </div>
      <p className="truncate text-xs text-muted">
        {row.username ? (
          <>
            UserID <span className="font-semibold text-foreground">{row.username}</span>
          </>
        ) : (
          "Belum ada UserID"
        )}
      </p>
      {row.email ? <p className="truncate text-xs text-muted">{row.email}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Row action menu                                                     */
/* ------------------------------------------------------------------ */

type Mode = null | "edit" | "password" | "reset" | "deactivate";

function StaffRowActions({ row, isSelf, onDelete }: { row: StaffTableRow; isSelf: boolean; onDelete: (rows: StaffTableRow[]) => void }) {
  const [mode, setMode] = useState<Mode>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const name = staffName(row);

  // Sends ONLY the status change: other fields are never overwritten with this (possibly stale) row.
  const setActive = (isActive: boolean) => {
    start(async () => {
      const res = await setStaffActiveAction(row.id, isActive);
      if (res.ok) {
        toast.success(isActive ? `${name} diaktifkan.` : `${name} dinonaktifkan.`);
        setMode(null);
      } else toast.error(res.message);
      router.refresh();
    });
  };

  const open = (m: Exclude<Mode, null>) => (o: boolean) => setMode(o ? m : null);

  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Aksi untuk ${name}`} disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownTrigger>
        <DropdownContent>
          <DropdownItem onSelect={() => setMode("edit")}>
            <Pencil /> Ubah data
          </DropdownItem>
          <DropdownItem onSelect={() => setMode("password")}>
            <KeyRound /> Atur kata sandi
          </DropdownItem>
          <DropdownItem disabled={!row.isActive} onSelect={() => setMode("reset")}>
            <Link2 /> Buat tautan reset
          </DropdownItem>
          {!isSelf ? (
            row.isActive ? (
              <DropdownItem onSelect={() => setMode("deactivate")}>
                <PowerOff /> Nonaktifkan
              </DropdownItem>
            ) : (
              <DropdownItem onSelect={() => setActive(true)}>
                <Power /> Aktifkan
              </DropdownItem>
            )
          ) : null}
          <DropdownItem asChild>
            <Link href={`/admin/staff/${row.id}`}>
              <Eye /> Lihat detail
            </Link>
          </DropdownItem>
          {!isSelf ? (
            <>
              <DropdownSeparator />
              <DropdownItem tone="danger" onSelect={() => onDelete([row])}>
                <Trash2 /> Hapus
              </DropdownItem>
            </>
          ) : null}
        </DropdownContent>
      </Dropdown>

      <EditStaffDialog staff={row} isSelf={isSelf} open={mode === "edit"} onOpenChange={open("edit")} />
      <SetPasswordDialog staff={row} open={mode === "password"} onOpenChange={open("password")} />
      <ResetLinkDialog staff={row} open={mode === "reset"} onOpenChange={open("reset")} />
      <ConfirmDialog
        open={mode === "deactivate"}
        onOpenChange={open("deactivate")}
        title={`Nonaktifkan ${name}?`}
        description="Akses langsung terputus, termasuk sesi yang sedang berjalan. Data yang pernah diinput tetap tersimpan dan tetap tercatat atas namanya."
        confirmLabel="Nonaktifkan akun"
        tone="danger"
        pending={pending}
        onConfirm={() => setActive(false)}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Delete dialog (single and bulk)                                     */
/* ------------------------------------------------------------------ */

function DeleteStaffDialog({
  targets,
  rows,
  currentUserId,
  onOpenChange,
  onDeleted,
  onFailed,
}: {
  targets: StaffTableRow[];
  rows: StaffTableRow[];
  currentUserId: string;
  onOpenChange: (open: boolean) => void;
  onDeleted: (ids: string[]) => void;
  onFailed: () => void;
}) {
  const targetIds = useMemo(() => new Set(targets.map((t) => t.id)), [targets]);
  const candidates = useMemo(() => {
    const list = rows.filter((r) => r.isActive && !targetIds.has(r.id));
    // Current superadmin first: it is the default target.
    return [...list.filter((r) => r.id === currentUserId), ...list.filter((r) => r.id !== currentUserId)];
  }, [rows, targetIds, currentUserId]);
  const [transferTo, setTransferTo] = useState(() => candidates[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const n = targets.length;
  const owned = targets.reduce((sum, t) => sum + t.activeOwned, 0);

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent
        title={n === 1 ? `Hapus ${staffName(targets[0]!)}?` : `Hapus ${n} staff?`}
        description="Akun dihapus permanen dan tidak bisa dipulihkan. Sesi yang sedang berjalan langsung berakhir. Riwayat audit dan catatan “Diinput oleh” tetap tersimpan."
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!transferTo) return;
            setError(null);
            start(async () => {
              const res = await deleteStaffAction({ ids: targets.map((t) => t.id), transferTo });
              if (res.ok) {
                toast.success(`${nf.format(res.data.deleted)} staff dihapus, ${nf.format(res.data.transferred)} data member dipindahkan.`);
                onDeleted(targets.map((t) => t.id));
              } else {
                setError(res.message);
                // Part of the selection may already be gone (deleted elsewhere): reload the rows so the
                // selection prunes itself to accounts that still exist.
                onFailed();
              }
              router.refresh();
            });
          }}
        >
          {error ? (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
            <p className="text-xs font-semibold text-muted">Akun yang dihapus</p>
            <ul className="mt-1 max-h-40 overflow-y-auto text-sm" aria-label="Akun yang dihapus">
              {targets.map((t) => (
                <li key={t.id} className="flex items-baseline justify-between gap-3 py-0.5">
                  <span className="truncate font-semibold">{staffName(t)}</span>
                  <span className="shrink-0 text-xs text-muted tnum">{nf.format(t.activeOwned)} data aktif</span>
                </li>
              ))}
            </ul>
          </div>
          <Field
            label="Pindahkan data member mereka ke"
            htmlFor="delete-transfer-to"
            hint={`Semua data member milik akun di atas berpindah pemilik: ${nf.format(owned)} data member aktif, ditambah data yang sudah dihapus (tetap tersimpan sebagai riwayat). Hanya akun aktif yang bisa menerima.`}
          >
            <NativeSelect id="delete-transfer-to" value={transferTo} onChange={(e) => setTransferTo(e.target.value)} disabled={pending}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {staffName(c)}
                  {c.id === currentUserId ? " (Anda)" : ""}
                  {c.role === "superadmin" ? " · Superadmin" : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" variant="danger" disabled={pending || !transferTo}>
              {pending ? "Menghapus…" : "Hapus permanen"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Table                                                               */
/* ------------------------------------------------------------------ */

export function StaffTable({ rows, currentUserId }: { rows: StaffTableRow[]; currentUserId: string }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [deleting, setDeleting] = useState<StaffTableRow[] | null>(null);

  const selectableIds = useMemo(() => rows.filter((r) => r.id !== currentUserId).map((r) => r.id), [rows, currentUserId]);
  // Selection stays in sync with the latest rows: ids that vanished (deleted elsewhere) drop out.
  const selected = useMemo(() => new Set(selectableIds.filter((id) => picked.has(id))), [selectableIds, picked]);
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const allSelected = selectableIds.length > 0 && selected.size === selectableIds.length;
  const someSelected = selected.size > 0 && !allSelected;

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggleAll = (on: boolean) => setPicked(on ? new Set(selectableIds) : new Set());

  if (!rows.length) return <EmptyState title="Belum ada staff" />;

  const renderSelect = (r: StaffTableRow) =>
    r.id === currentUserId ? (
      <span className="inline-block size-6" aria-hidden />
    ) : (
      <SelectBox label={`Pilih ${staffName(r)}`} checked={selected.has(r.id)} onChange={(on) => toggle(r.id, on)} />
    );

  return (
    <>
      {/* Always mounted so screen readers announce every change of the selection count. */}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {selected.size > 0 ? `${nf.format(selected.size)} staff dipilih` : ""}
      </p>
      {selected.size > 0 ? (
        <div
          role="region"
          aria-label="Tindakan untuk staff terpilih"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary-soft px-4 py-2.5 sm:px-5"
        >
          <p className="text-sm font-semibold text-primary" aria-hidden>
            {nf.format(selected.size)} staff dipilih
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => toggleAll(false)}>
              Batalkan pilihan
            </Button>
            <Button variant="danger" onClick={() => setDeleting(selectedRows)}>
              <Trash2 /> Hapus {nf.format(selected.size)} staff
            </Button>
          </div>
        </div>
      ) : null}

      {/* Desktop / tablet */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Daftar staff</caption>
          <thead className="bg-surface-2 text-left text-xs text-muted">
            <tr>
              <th scope="col" className="w-12 py-2 pr-1 pl-5">
                {selectableIds.length ? (
                  <SelectBox label="Pilih semua staff" checked={allSelected} indeterminate={someSelected} onChange={toggleAll} />
                ) : null}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">Nama</th>
              <th scope="col" className="px-4 py-3 font-semibold">Role</th>
              <th scope="col" className="px-4 py-3 font-semibold">Status</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Diterima bulan ini</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Data aktif dimiliki</th>
              <th scope="col" className="px-4 py-3 font-semibold">Dibuat</th>
              <th scope="col" className="py-3 pr-5 pl-2 text-right font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isSelf = r.id === currentUserId;
              return (
                <tr key={r.id} className={cn("border-t border-border hover:bg-surface-2/60", selected.has(r.id) && "bg-primary-soft/50")}>
                  <td className="py-2 pr-1 pl-5 align-middle">{renderSelect(r)}</td>
                  <td className="max-w-72 px-4 py-3">
                    <NameCell row={r} isSelf={isSelf} />
                  </td>
                  <td className="px-4 py-3">
                    <RoleBadge role={r.role} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge active={r.isActive} />
                  </td>
                  <td className="px-4 py-3 text-right tnum">{nf.format(r.accepted)}</td>
                  <td className="px-4 py-3 text-right tnum">{nf.format(r.activeOwned)}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">{r.createdLabel}</td>
                  <td className="py-1.5 pr-3 pl-2 text-right">
                    <StaffRowActions row={r} isSelf={isSelf} onDelete={setDeleting} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile: stacked entries */}
      <div className="md:hidden">
        {selectableIds.length ? (
          <div className="flex items-center gap-3 border-b border-border bg-surface-2 px-4 py-1.5 text-xs font-semibold text-muted">
            <SelectBox label="Pilih semua staff" checked={allSelected} indeterminate={someSelected} onChange={toggleAll} />
            <span aria-hidden>Pilih semua</span>
          </div>
        ) : null}
        <ul className="divide-y divide-border" aria-label="Daftar staff">
          {rows.map((r) => {
            const isSelf = r.id === currentUserId;
            return (
              <li key={r.id} className={cn("flex items-start gap-3 px-4 py-3", selected.has(r.id) && "bg-primary-soft/50")}>
                <div className="pt-1.5">{renderSelect(r)}</div>
                <div className="grid min-w-0 flex-1 gap-1.5">
                  <NameCell row={r} isSelf={isSelf} />
                  <div className="flex flex-wrap gap-1.5">
                    <RoleBadge role={r.role} />
                    <StatusBadge active={r.isActive} />
                  </div>
                  <p className="text-xs text-muted tnum">
                    {nf.format(r.accepted)} diterima bulan ini · {nf.format(r.activeOwned)} data aktif · dibuat {r.createdLabel}
                  </p>
                </div>
                <StaffRowActions row={r} isSelf={isSelf} onDelete={setDeleting} />
              </li>
            );
          })}
        </ul>
      </div>

      {deleting ? (
        <DeleteStaffDialog
          key={deleting.map((d) => d.id).join(",")}
          targets={deleting}
          rows={rows}
          currentUserId={currentUserId}
          onOpenChange={(o) => {
            if (!o) setDeleting(null);
          }}
          onDeleted={(ids) => {
            setDeleting(null);
            setPicked((prev) => {
              const next = new Set(prev);
              ids.forEach((id) => next.delete(id));
              return next;
            });
          }}
          onFailed={() => {
            // Drop ids that no longer exist from the raw selection too (the derived `selected`
            // already ignores them once the refreshed rows arrive).
            setPicked((prev) => new Set([...prev].filter((id) => selectableIds.includes(id))));
          }}
        />
      ) : null}
    </>
  );
}
