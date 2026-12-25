"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloudDownload, FileSpreadsheet, Mail, RefreshCw, Upload } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatMetricValue, type Metric } from "@/lib/server/backup/levels";
import type { UsageResult } from "@/lib/server/backup/usage";
import type { BackupMeta } from "@/lib/server/backup/monitor";
import type { RestoreSummary } from "@/lib/server/backup/restore";
import { checkUsageNowAction, sendBackupNowAction } from "./actions";
import { MAX_BACKUP_UPLOAD_BYTES, REPLACE_CONFIRM_TEXT } from "./constants";

interface Config {
  recipients: string[];
  smtpReady: boolean;
  mailReady: boolean;
  usageApiReady: boolean;
  cronReady: boolean;
  encrypted: boolean;
  threshold: number;
  levels: number[];
  intervalDays: number;
}

const REASON_LABEL: Record<string, string> = {
  threshold: "mendekati batas",
  scheduled: "berkala",
  manual: "manual",
  pre_restore: "pengaman sebelum pemulihan",
};

function meterState(percent: number, threshold: number) {
  if (percent >= 95) return { label: "Hampir penuh", bar: "bg-danger", tone: "danger" as const };
  if (percent >= threshold) return { label: "Mendekati batas", bar: "bg-marker", tone: "marker" as const };
  return { label: "Aman", bar: "bg-primary", tone: "success" as const };
}

function UsageMeter({ m, threshold }: { m: Metric; threshold: number }) {
  const s = meterState(m.percent, threshold);
  const width = Math.min(m.percent, 100);
  return (
    <li className="grid gap-3 rounded-2xl border border-border bg-surface p-5" data-testid={`usage-${m.key}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-muted">{m.label}</p>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="text-2xl font-bold tabular-nums">
        {formatMetricValue(m, m.used)}
        <span className="text-sm font-medium text-muted"> / {formatMetricValue(m, m.limit)}</span>
      </p>
      <div
        role="meter"
        aria-label={`Pemakaian ${m.label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`${m.percent}% terpakai, ${s.label.toLowerCase()}`}
        className="relative h-2.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-border"
      >
        <div className={cn("h-full rounded-full", s.bar)} style={{ width: `${width}%` }} />
        <span aria-hidden className="absolute top-0 h-full w-px bg-foreground/40" style={{ left: `${threshold}%` }} />
      </div>
      <p className="text-sm tabular-nums text-muted">{m.percent}% terpakai bulan ini</p>
    </li>
  );
}

function StatusRow({ ok, label, children }: { ok: boolean; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-border py-3 last:border-b-0 sm:grid-cols-[14rem_1fr] sm:gap-4">
      <dt className="text-sm font-semibold">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={ok ? "success" : "neutral"}>{ok ? "Siap" : "Belum diatur"}</Badge>
        <span className="text-muted">{children}</span>
      </dd>
    </div>
  );
}

function CountRow({ label, c }: { label: string; c: { added: number; existing: number; conflicts: number } }) {
  return (
    <tr className="border-t border-border">
      <th scope="row" className="py-2 pr-4 text-left font-medium">{label}</th>
      <td className="py-2 pr-4 tabular-nums">{c.added}</td>
      <td className="py-2 pr-4 tabular-nums">{c.existing}</td>
      <td className="py-2 tabular-nums">{c.conflicts}</td>
    </tr>
  );
}

function RestorePanel({ mailReady, encrypted }: { mailReady: boolean; encrypted: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ summary: RestoreSummary; safetySent: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Pilih file backup .rmsdb terlebih dahulu.");
    if (file.size > MAX_BACKUP_UPLOAD_BYTES) return setError("Ukuran file backup maksimal 4 MB.");
    if (mode === "replace" && confirm.trim().toUpperCase() !== REPLACE_CONFIRM_TEXT) {
      return setError(`Ketik ${REPLACE_CONFIRM_TEXT} untuk memastikan Anda ingin mengganti seluruh data.`);
    }
    const body = new FormData();
    body.set("file", file);
    body.set("mode", mode);
    if (mode === "replace") body.set("confirm", confirm);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/backup/restore", { method: "POST", body });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; summary: RestoreSummary; safetySent: boolean }
        | { error?: { message?: string } }
        | null;
      if (!res.ok || !data || !("ok" in data)) {
        setError((data && "error" in data && data.error?.message) || "Pemulihan gagal. Coba lagi.");
        return;
      }
      setResult({ summary: data.summary, safetySent: data.safetySent });
      toast.success("Pemulihan selesai.");
      if (fileRef.current) fileRef.current.value = "";
      setConfirm("");
      router.refresh();
    } catch {
      setError("Koneksi terputus. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  const s = result?.summary;
  return (
    <Panel
      title="Pulihkan dari file backup"
      description={`Unggah file .rmsdb dari email backup atau tombol unduh di atas.${encrypted ? " File terenkripsi hanya bisa dibuka dengan BACKUP_ENCRYPTION_KEY yang sama." : ""}`}
    >
      <form onSubmit={submit} className="grid max-w-2xl gap-5" aria-describedby="restore-help">
        <div className="grid gap-1.5">
          <label htmlFor="backup-file" className="text-sm font-semibold">File backup (.rmsdb)</label>
          <input
            ref={fileRef}
            id="backup-file"
            name="file"
            type="file"
            accept=".rmsdb,application/octet-stream"
            className="block w-full rounded-md border border-border-strong bg-surface text-sm file:mr-3 file:h-11 file:cursor-pointer file:border-0 file:bg-surface-2 file:px-4 file:font-semibold file:text-foreground"
          />
        </div>

        <fieldset className="grid gap-3">
          <legend className="mb-1 text-sm font-semibold">Cara memulihkan</legend>
          <label className={cn("flex cursor-pointer gap-3 rounded-lg border p-4", mode === "merge" ? "border-primary bg-primary-soft" : "border-border")}>
            <input type="radio" name="mode" value="merge" checked={mode === "merge"} onChange={() => setMode("merge")} className="mt-1 size-4 accent-[var(--color-primary)]" />
            <span>
              <span className="block font-semibold">Gabungkan (disarankan)</span>
              <span id="restore-help" className="block text-sm text-muted">
                Hanya menambah data yang belum ada. Data lama tidak ditimpa dan tidak dihapus. Data yang bentrok (UserID, email, atau pasangan UserID+Referral yang sudah dipakai) dilewati.
              </span>
            </span>
          </label>
          <label className={cn("flex cursor-pointer gap-3 rounded-lg border p-4", mode === "replace" ? "border-danger bg-danger-soft" : "border-border")}>
            <input type="radio" name="mode" value="replace" checked={mode === "replace"} onChange={() => setMode("replace")} className="mt-1 size-4 accent-[var(--color-danger)]" />
            <span>
              <span className="block font-semibold">Ganti semua data</span>
              <span className="block text-sm text-muted">
                Menghapus akun, data member, percobaan input, dan pengaturan saat ini, lalu memuat isi backup. Log audit tetap disimpan.{" "}
                {mailReady ? "Sebelumnya, backup data saat ini dikirim dulu ke email." : "Email backup belum diatur: unduh file .rmsdb dulu sebagai cadangan."}
              </span>
            </span>
          </label>
        </fieldset>

        {mode === "replace" ? (
          <div className="grid gap-1.5">
            <label htmlFor="restore-confirm" className="text-sm font-semibold">Ketik {REPLACE_CONFIRM_TEXT} untuk melanjutkan</label>
            <Input id="restore-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="max-w-xs" />
          </div>
        ) : null}

        {error ? <p role="alert" className="text-sm font-medium text-danger">{error}</p> : null}

        <Button type="submit" variant={mode === "replace" ? "danger" : "primary"} disabled={busy} className="justify-self-start">
          <Upload aria-hidden />
          {busy ? "Memulihkan…" : mode === "replace" ? "Ganti semua data" : "Gabungkan data"}
        </Button>
      </form>

      {s ? (
        <div className="mt-6 grid gap-3" role="status" aria-label="Hasil pemulihan">
          <p className="text-sm">
            Pemulihan <b>{s.mode === "replace" ? "ganti semua" : "gabungkan"}</b> dari backup {formatDateTime(s.backupCreatedAt)} selesai.
            {result?.safetySent ? " Backup pengaman sudah dikirim ke email." : ""}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full max-w-2xl text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">Jenis</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Ditambahkan</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Sudah ada</th>
                  <th scope="col" className="py-2 font-medium">Bentrok, dilewati</th>
                </tr>
              </thead>
              <tbody>
                <CountRow label="Akun" c={s.users} />
                <CountRow label="Data member" c={s.referrals} />
                <CountRow label="Percobaan input" c={s.attempts} />
                <CountRow label="Log audit" c={s.audit} />
                <CountRow label="Pengaturan" c={s.settings} />
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

export function BackupView({ tz, usage, meta, config }: { tz: string; usage: UsageResult; meta: BackupMeta; config: Config }) {
  const router = useRouter();
  const [sending, startSend] = useTransition();
  const [checking, startCheck] = useTransition();

  return (
    <div className="grid gap-6">
      <Panel
        title="Pemakaian Upstash bulan ini"
        description={
          usage.status === "ok"
            ? `Diperbarui ${formatDateTime(usage.fetchedAt, tz)}. Backup otomatis dikirim saat pemakaian mencapai ${config.levels.join("%, ")}%.`
            : "Sumber data: Upstash Developer API."
        }
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={checking}
            onClick={() =>
              startCheck(async () => {
                const res = await checkUsageNowAction();
                if (!res.ok) return void toast.error(res.message);
                toast.success(res.data.sent ? "Pemakaian melewati batas: backup dikirim ke email." : "Pemakaian sudah diperbarui.");
                router.refresh();
              })
            }
          >
            <RefreshCw aria-hidden className={cn(checking && "animate-spin motion-reduce:animate-none")} />
            {checking ? "Memeriksa…" : "Periksa sekarang"}
          </Button>
        }
      >
        {usage.status === "ok" ? (
          <ul className="grid gap-3 md:grid-cols-3">
            {usage.metrics.map((m) => (
              <UsageMeter key={m.key} m={m} threshold={config.threshold} />
            ))}
          </ul>
        ) : usage.status === "not_configured" ? (
          <div className="grid gap-2 text-sm">
            <p className="font-semibold">Pemantauan pemakaian belum terhubung.</p>
            <p className="max-w-2xl text-muted">
              Isi UPSTASH_MGMT_EMAIL, UPSTASH_MGMT_API_KEY, dan UPSTASH_DATABASE_ID di environment. API key dibuat di Upstash Console &gt; Account &gt; Management API.
              {config.intervalDays > 0 ? ` Sementara itu backup berkala tetap dikirim tiap ${config.intervalDays} hari.` : ""}
            </p>
          </div>
        ) : (
          <p role="alert" className="text-sm font-medium text-danger">{usage.message}</p>
        )}
      </Panel>

      <Panel
        title="Backup ke email"
        description="Berisi file Excel untuk dibaca dan file .rmsdb untuk dipulihkan. Kata sandi tidak pernah ditulis di Excel."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary" size="sm">
              <a href="/api/admin/backup/download?format=xlsx" download>
                <FileSpreadsheet aria-hidden />
                Unduh Excel
              </a>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <a href="/api/admin/backup/download?format=rmsdb" download>
                <CloudDownload aria-hidden />
                Unduh .rmsdb
              </a>
            </Button>
            <Button
              size="sm"
              disabled={sending || !config.mailReady}
              onClick={() =>
                startSend(async () => {
                  const res = await sendBackupNowAction();
                  if (!res.ok) return void toast.error(res.message);
                  toast.success(`Backup dikirim ke ${res.data.recipients} email.`);
                  router.refresh();
                })
              }
            >
              <Mail aria-hidden />
              {sending ? "Mengirim…" : "Kirim backup sekarang"}
            </Button>
          </div>
        }
      >
        <dl>
          <StatusRow ok={config.recipients.length > 0} label="Email penerima">
            {config.recipients.length ? config.recipients.join(", ") : "Isi BACKUP_EMAIL_TO (pisahkan dengan koma)."}
          </StatusRow>
          <StatusRow ok={config.smtpReady} label="Server email (SMTP)">
            {config.smtpReady ? "Terhubung lewat SMTP_HOST di environment." : "Isi SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM."}
          </StatusRow>
          <StatusRow ok={config.cronReady} label="Pemeriksaan terjadwal">
            {config.cronReady ? "Tiap hari lewat Vercel Cron, plus otomatis tiap 10 menit saat panel dipakai." : "Isi CRON_SECRET agar Vercel Cron bisa berjalan. Pemeriksaan saat panel dipakai tetap jalan."}
          </StatusRow>
          <StatusRow ok={config.encrypted} label="Enkripsi file .rmsdb">
            {config.encrypted ? "AES-256-GCM dengan BACKUP_ENCRYPTION_KEY." : "Opsional. Isi BACKUP_ENCRYPTION_KEY agar hash kata sandi di lampiran ikut terenkripsi."}
          </StatusRow>
        </dl>
        <p className="mt-4 text-sm text-muted" data-testid="backup-last">
          {meta.lastSentAt
            ? `Backup terakhir: ${formatDateTime(meta.lastSentAt, tz)} (${REASON_LABEL[meta.lastReason ?? ""] ?? meta.lastReason}).`
            : "Belum ada backup yang terkirim."}
          {meta.lastError && meta.lastErrorAt ? ` Pengiriman gagal terakhir ${formatDateTime(meta.lastErrorAt, tz)}.` : ""}
        </p>
      </Panel>

      <RestorePanel mailReady={config.mailReady} encrypted={config.encrypted} />
    </div>
  );
}
