"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { nf } from "@/lib/format";
import type { MemberRow } from "@/lib/server/referrals";
import { bulkDeleteMembersAction, bulkRestoreMembersAction } from "./actions";

/** Native checkbox inside a 44px tap target. */
export function MemberSelectBox({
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

type Mode = null | "delete" | "restore";

/**
 * Selection bar for the Superadmin member list: bulk soft delete and (when deleted rows can be
 * listed) bulk restore. Deleting is the same soft delete as the per-row "Hapus".
 */
export function MembersBulkBar({
  selectedRows,
  allowRestore,
  onClear,
  onDone,
  onFailed,
}: {
  selectedRows: MemberRow[];
  allowRestore: boolean;
  onClear: () => void;
  onDone: (ids: string[]) => void;
  onFailed: () => void;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const toDelete = selectedRows.filter((r) => r.status === "active");
  const toRestore = selectedRows.filter((r) => r.status === "deleted");
  const count = selectedRows.length;
  const delN = nf.format(toDelete.length);
  const resN = nf.format(toRestore.length);

  const runBulk = (kind: "delete" | "restore") => {
    const targets = kind === "delete" ? toDelete : toRestore;
    const ids = targets.map((r) => r.id);
    if (!ids.length) return;
    start(async () => {
      const res = kind === "delete" ? await bulkDeleteMembersAction(ids) : await bulkRestoreMembersAction(ids);
      if (res.ok) {
        const { affected, skipped } = res.data;
        const main = kind === "delete" ? `${nf.format(affected)} data dihapus.` : `${nf.format(affected)} data dipulihkan.`;
        const extra = skipped
          ? ` ${nf.format(skipped)} data dilewati karena ${kind === "delete" ? "sudah dihapus" : "sudah aktif"} atau tidak ditemukan.`
          : "";
        if (affected > 0) toast.success(main + extra);
        else toast.info(main + extra);
        setMode(null);
        onDone(ids);
      } else {
        toast.error(res.message);
        setMode(null);
        onFailed();
      }
      router.refresh();
    });
  };

  return (
    <>
      {/* Always mounted so screen readers announce every change of the selection count. */}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {count > 0 ? `${nf.format(count)} data dipilih` : ""}
      </p>
      {count > 0 ? (
        <div
          role="region"
          aria-label="Tindakan untuk data terpilih"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary-soft px-4 py-2.5 sm:px-5"
        >
          <p className="text-sm font-semibold text-primary" aria-hidden>
            {nf.format(count)} data dipilih
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={onClear} disabled={pending}>
              Batalkan pilihan
            </Button>
            {allowRestore && toRestore.length > 0 ? (
              <Button variant="secondary" onClick={() => setMode("restore")} disabled={pending}>
                <RotateCcw /> Pulihkan {resN} data
              </Button>
            ) : null}
            {toDelete.length > 0 ? (
              <Button variant="danger" onClick={() => setMode("delete")} disabled={pending}>
                <Trash2 /> Hapus {delN} data
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={mode === "delete"}
        onOpenChange={(o) => setMode(o ? "delete" : null)}
        title={`Hapus ${delN} data member?`}
        description={
          <div className="grid gap-2">
            <p>
              Data terpilih dipindahkan ke status <strong className="text-foreground">Dihapus</strong> dan tidak lagi tampil di daftar aktif. Datanya tetap tersimpan dan setiap perubahan dicatat di log audit.
            </p>
            <p>Pasangan UserID + Referral tetap tercadang, jadi tidak bisa diinput ulang. Superadmin dapat memulihkannya nanti.</p>
          </div>
        }
        confirmLabel={`Hapus ${delN} data`}
        tone="danger"
        pending={pending}
        onConfirm={() => runBulk("delete")}
      />
      <ConfirmDialog
        open={mode === "restore"}
        onOpenChange={(o) => setMode(o ? "restore" : null)}
        title={`Pulihkan ${resN} data member?`}
        description="Data terpilih kembali aktif untuk pemiliknya masing-masing. Setiap perubahan dicatat di log audit."
        confirmLabel={`Pulihkan ${resN} data`}
        pending={pending}
        onConfirm={() => runBulk("restore")}
      />
    </>
  );
}
