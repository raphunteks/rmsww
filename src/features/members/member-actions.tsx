"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRightLeft, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { FIELD_MESSAGES } from "@/lib/errors";
import { phoneError, textFieldError } from "@/lib/validation/referral";
import type { MemberRow } from "@/lib/server/referrals";
import {
  adminDeleteMemberAction, adminRestoreMemberAction, adminTransferMemberAction, adminUpdateMemberAction,
} from "@/features/referrals/actions";

type Mode = null | "edit" | "delete" | "restore" | "transfer";

export function MemberActions({ row, owners }: { row: MemberRow; owners: { id: string; name: string }[] }) {
  const [mode, setMode] = useState<Mode>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const runAction = (fn: () => Promise<{ ok: boolean; message?: string }>, success: string) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        setMode(null);
        router.refresh();
      } else toast.error(res.message);
    });

  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Aksi untuk ${row.userId}`}>
            <MoreHorizontal />
          </Button>
        </DropdownTrigger>
        <DropdownContent>
          <DropdownItem onSelect={() => setMode("edit")}>
            <Pencil /> Ubah data
          </DropdownItem>
          <DropdownItem onSelect={() => setMode("transfer")}>
            <ArrowRightLeft /> Pindahkan pemilik
          </DropdownItem>
          {row.status === "active" ? (
            <DropdownItem tone="danger" onSelect={() => setMode("delete")}>
              <Trash2 /> Hapus
            </DropdownItem>
          ) : (
            <DropdownItem onSelect={() => setMode("restore")}>
              <RotateCcw /> Pulihkan
            </DropdownItem>
          )}
        </DropdownContent>
      </Dropdown>

      <EditDialog
        open={mode === "edit"}
        onOpenChange={(o) => setMode(o ? "edit" : null)}
        row={row}
        pending={pending}
        onSave={(v) => runAction(() => adminUpdateMemberAction(row.id, v), "Data berhasil diperbarui.")}
      />
      <TransferDialog
        open={mode === "transfer"}
        onOpenChange={(o) => setMode(o ? "transfer" : null)}
        row={row}
        owners={owners}
        pending={pending}
        onSave={(ownerId) => runAction(() => adminTransferMemberAction(row.id, ownerId), "Pemilik data berhasil dipindahkan.")}
      />
      <ConfirmDialog
        open={mode === "delete"}
        onOpenChange={(o) => setMode(o ? "delete" : null)}
        title="Hapus data ini?"
        description={
          <>
            Data <strong className="text-foreground">{row.userId}</strong> + <strong className="text-foreground">{row.referral}</strong> disembunyikan dari daftar aktif. Pasangan ini tetap tercadang dan tidak bisa diinput ulang. Anda bisa memulihkannya kapan saja.
          </>
        }
        confirmLabel="Hapus data"
        tone="danger"
        pending={pending}
        onConfirm={() => runAction(() => adminDeleteMemberAction(row.id), "Data dihapus.")}
      />
      <ConfirmDialog
        open={mode === "restore"}
        onOpenChange={(o) => setMode(o ? "restore" : null)}
        title="Pulihkan data ini?"
        description={`Data ${row.userId} + ${row.referral} kembali aktif untuk pemiliknya.`}
        confirmLabel="Pulihkan data"
        pending={pending}
        onConfirm={() => runAction(() => adminRestoreMemberAction(row.id), "Data dipulihkan.")}
      />
    </>
  );
}

function EditDialog({
  open, onOpenChange, row, pending, onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  row: MemberRow;
  pending: boolean;
  onSave: (v: { userId: string; phoneNumber: string; referral: string }) => void;
}) {
  const [v, setV] = useState({ userId: row.userId, phoneNumber: row.phoneNumber, referral: row.referral });
  const errors = {
    userId: textFieldError("USER_ID", v.userId),
    phoneNumber: phoneError(v.phoneNumber),
    referral: textFieldError("REFERRAL", v.referral),
  };
  const invalid = Object.values(errors).some(Boolean);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Ubah data member" description="Perubahan dicatat di log audit. Pasangan UserID + Referral tetap harus unik.">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid) onSave(v);
          }}
        >
          {(["userId", "phoneNumber", "referral"] as const).map((k) => (
            <Field key={k} label={k === "userId" ? "UserID" : k === "phoneNumber" ? "Nomor HP" : "Referral"} htmlFor={`edit-${k}`} error={errors[k] ? FIELD_MESSAGES[errors[k]!] : undefined}>
              <Input id={`edit-${k}`} value={v[k]} inputMode={k === "phoneNumber" ? "tel" : undefined} onChange={(e) => setV({ ...v, [k]: e.target.value })} aria-invalid={Boolean(errors[k])} />
            </Field>
          ))}
          <Field label="Diinput oleh" htmlFor="edit-creator" hint="Tidak dapat diubah.">
            <Input id="edit-creator" value={row.createdByLabel} readOnly />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={pending || invalid}>
              {pending ? "Menyimpan…" : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({
  open, onOpenChange, row, owners, pending, onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  row: MemberRow;
  owners: { id: string; name: string }[];
  pending: boolean;
  onSave: (ownerId: string) => void;
}) {
  const candidates = owners.filter((o) => o.id !== row.ownerId);
  const [target, setTarget] = useState(candidates[0]?.id ?? "");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Pindahkan pemilik" description={`Pemilik saat ini: ${row.ownerName ?? "—"}. "Diinput oleh" tetap ${row.createdByLabel}.`}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (target) onSave(target);
          }}
        >
          <Field label="Pemilik baru" htmlFor="new-owner" hint="Hanya akun aktif yang bisa menerima data.">
            <NativeSelect id="new-owner" value={target} onChange={(e) => setTarget(e.target.value)}>
              {candidates.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={pending || !target}>
              {pending ? "Memindahkan…" : "Pindahkan pemilik"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
