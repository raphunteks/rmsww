import type { AuditRow } from "@/lib/server/audit";
import type { Json } from "@/types/database.types";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/panel";

export const ACTION_LABELS: Record<string, string> = {
  "referral.batch_submitted": "Mengirim data member",
  "referral.updated": "Mengubah data member",
  "referral.soft_deleted": "Menghapus data member",
  "referral.restored": "Memulihkan data member",
  "referral.transferred": "Memindahkan pemilik data",
  "profile.self_updated": "Mengubah profil sendiri",
  "staff.updated": "Mengubah akun staff",
  "staff.deactivated": "Menonaktifkan akun",
  "staff.reactivated": "Mengaktifkan kembali akun",
  "staff.create_requested": "Meminta pembuatan akun",
  "staff.created": "Membuat akun staff",
  "staff.create_failed": "Pembuatan akun gagal",
  "staff.password_reset_requested": "Meminta reset kata sandi",
  "staff.password_reset_sent": "Email reset kata sandi terkirim",
  "staff.password_reset_failed": "Reset kata sandi gagal",
  "staff.auth_ban_synced": "Status login disinkronkan",
  "staff.auth_ban_failed": "Sinkronisasi status login gagal",
  "settings.updated": "Mengubah pengaturan",
  "superadmin.bootstrapped": "Superadmin pertama dibuat",
  "export.referrals": "Mengekspor data member",
  "export.report": "Mengekspor laporan",
};

const FIELD_LABELS: Record<string, string> = {
  userId: "UserID", phoneNumber: "Nomor HP", referral: "Referral", ownerId: "Pemilik", deletedAt: "Dihapus",
  fullName: "Nama", role: "Role", isActive: "Aktif", value: "Nilai", total: "Total", accepted: "Diterima",
  duplicate: "Duplikat", invalid: "Tidak valid", source: "Sumber",
};

function fmt(v: Json | undefined): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "ya" : "tidak";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function Changes({ row }: { row: AuditRow }) {
  const o = (row.oldValues ?? {}) as Record<string, Json>;
  const n = (row.newValues ?? {}) as Record<string, Json>;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => fmt(o[k]) !== fmt(n[k]));
  const meta = (row.metadata ?? {}) as Record<string, Json>;
  const metaKeys = Object.keys(meta).filter((k) => FIELD_LABELS[k]);
  if (!keys.length && !metaKeys.length) return null;
  return (
    <ul className="mt-1 grid gap-0.5 text-xs text-muted">
      {keys.map((k) => (
        <li key={k} className="tnum">
          {FIELD_LABELS[k] ?? k}: <span className="line-through decoration-danger/60">{fmt(o[k])}</span> → <span className="text-foreground">{fmt(n[k])}</span>
        </li>
      ))}
      {metaKeys.length > 0 && <li className="tnum">{metaKeys.map((k) => `${FIELD_LABELS[k]} ${fmt(meta[k])}`).join(" · ")}</li>}
    </ul>
  );
}

export function AuditList({ rows, tz }: { rows: AuditRow[]; tz: string }) {
  if (!rows.length) return <EmptyState title="Belum ada riwayat" />;
  return (
    <ol className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-x-4 px-5 py-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <time className="text-xs text-muted tnum" dateTime={r.createdAt}>{formatDateTime(r.createdAt, tz)}</time>
          <div className="min-w-0">
            <p className="text-sm">
              <span className="font-semibold">{r.actorName ?? "Sistem"}</span> — {ACTION_LABELS[r.action] ?? r.action}
              {r.entityId && <span className="text-muted"> · {r.entityType} {r.entityId.slice(0, 8)}</span>}
            </p>
            <Changes row={r} />
          </div>
        </li>
      ))}
    </ol>
  );
}
