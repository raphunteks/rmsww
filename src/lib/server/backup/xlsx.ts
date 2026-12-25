import "server-only";
import { buildWorkbook } from "@/lib/server/exports";
import { formatDateTime } from "@/lib/format";
import type { Snapshot } from "./format";

const TZ = "Asia/Makassar";

const STATUS_LABEL: Record<string, string> = { accepted: "Diterima", duplicate: "Duplikat", invalid: "Tidak valid", failed: "Gagal" };

/**
 * Human-readable copy of a snapshot. Password hashes are never written to the spreadsheet;
 * only the .rmsdb file carries them, so accounts can be restored with their passwords.
 */
export async function buildBackupXlsx(snap: Snapshot): Promise<Buffer> {
  const names = new Map(snap.users.map((u) => [u.id, u.fullName || u.username || u.email || u.id]));
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? "(akun dihapus)") : "");
  const at = (iso: string | null) => (iso ? formatDateTime(iso, TZ) : "");
  const active = snap.referrals.filter((r) => !r.deletedAt).length;

  return buildWorkbook([
    {
      name: "Ringkasan",
      header: ["Keterangan", "Nilai"],
      rows: [
        ["Dibuat", at(snap.createdAt)],
        ["Akun (Superadmin + Staff)", snap.users.length],
        ["Data member", snap.referrals.length],
        ["Data member aktif", active],
        ["Data member dihapus (tetap tercadang)", snap.referrals.length - active],
        ["Percobaan input", snap.attempts.length],
        ["Log audit", snap.audit.length],
        ["Pulihkan data", "Unggah file .rmsdb di menu Sistem > Backup. File Excel ini hanya untuk dibaca."],
      ],
    },
    {
      name: "Akun",
      header: ["ID", "UserID", "Email", "Nama", "Peran", "Status", "Dibuat", "Diubah"],
      rows: snap.users.map((u) => [
        u.id,
        u.username ?? "",
        u.email ?? "",
        u.fullName,
        u.role === "superadmin" ? "Superadmin" : "Staff",
        u.isActive ? "Aktif" : "Nonaktif",
        at(u.createdAt),
        at(u.updatedAt),
      ]),
      textCols: [2],
    },
    {
      name: "Data Member",
      header: ["UserID", "Nomor HP", "Referral", "Diinput oleh", "Pemilik", "Status", "Dibuat", "Diubah", "Dihapus", "ID"],
      rows: snap.referrals.map((r) => [
        r.userId,
        r.phoneNumber,
        r.referralCode,
        r.createdByName || nameOf(r.createdBy),
        nameOf(r.ownerId),
        r.deletedAt ? "Dihapus" : "Aktif",
        at(r.createdAt),
        at(r.updatedAt),
        at(r.deletedAt),
        r.id,
      ]),
      textCols: [1, 2, 3],
    },
    {
      name: "Percobaan Input",
      header: ["Waktu", "Staff", "Baris", "UserID", "Referral", "Status", "Kode galat", "Batch"],
      rows: snap.attempts.map((a) => [
        at(a.createdAt),
        nameOf(a.staffId),
        a.rowNumber,
        a.userIdNormalized ?? "",
        a.referralNormalized ?? "",
        STATUS_LABEL[a.status] ?? a.status,
        a.errorCode ?? "",
        a.batchId,
      ]),
      textCols: [4, 5],
    },
    {
      name: "Log Audit",
      header: ["No", "Waktu", "Pelaku", "Aksi", "Jenis", "ID data", "Metadata"],
      rows: snap.audit.map((a) => [a.id, at(a.createdAt), nameOf(a.actorId), a.action, a.entityType, a.entityId ?? "", JSON.stringify(a.metadata ?? {})]),
    },
    {
      name: "Pengaturan",
      header: ["Kunci", "Nilai"],
      rows: Object.entries(snap.settings),
    },
  ]);
}
