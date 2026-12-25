import "server-only";
import { getRedis, rk } from "@/lib/redis/client";
import { writeAudit } from "@/lib/redis/store";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { backupConfig } from "./config";
import { backupBaseName, encodeSnapshot, RMSDB_EXT } from "./format";
import { alertLevels, formatMetricValue, reachedLevel, type Metric } from "./levels";
import { escapeHtml, sendMail } from "./mailer";
import { readSnapshot } from "./snapshot";
import { getUsage } from "./usage";
import { buildBackupXlsx } from "./xlsx";

const TZ = "Asia/Makassar";
const metaKey = () => rk("backup:meta");

export type BackupReason = "threshold" | "scheduled" | "manual" | "pre_restore";

export interface BackupMeta {
  lastSentAt?: string;
  lastReason?: string;
  lastError?: string;
  lastErrorAt?: string;
  lastCheckAt?: string;
}

export async function getBackupMeta(): Promise<BackupMeta> {
  const raw = (await getRedis().hgetall<Record<string, unknown>>(metaKey())) ?? {};
  const out: BackupMeta = {};
  for (const [k, v] of Object.entries(raw)) (out as Record<string, string>)[k] = String(v);
  return out;
}

/** Builds both backup files from one snapshot. */
export async function buildBackupFiles() {
  const snap = await readSnapshot();
  const base = backupBaseName(new Date(snap.createdAt));
  const [xlsx, rmsdb] = await Promise.all([buildBackupXlsx(snap), Promise.resolve(encodeSnapshot(snap, backupConfig.encryptionKey))]);
  return { snap, base, xlsx, rmsdb, encrypted: Boolean(backupConfig.encryptionKey) };
}

const REASON_TITLE: Record<BackupReason, string> = {
  threshold: "Pemakaian Upstash mendekati batas",
  scheduled: "Backup berkala",
  manual: "Backup manual dari panel",
  pre_restore: "Backup pengaman sebelum pemulihan",
};

/**
 * Sends a full backup (Excel + .rmsdb) to every address in BACKUP_EMAIL_TO.
 * Records the result in backup:meta and the audit log. Throws when mail is not set up or fails.
 */
export async function sendBackup(opts: { reason: BackupReason; actorId?: string | null; metrics?: Metric[]; note?: string }) {
  const redis = getRedis();
  try {
    const { snap, base, xlsx, rmsdb, encrypted } = await buildBackupFiles();
    const when = formatDateTime(snap.createdAt, TZ);
    const title = REASON_TITLE[opts.reason];
    const top = opts.metrics?.length ? [...opts.metrics].sort((a, b) => b.percent - a.percent)[0] : undefined;
    const subject = `[RMS] ${title}${top ? ` (${top.label} ${top.percent}%)` : ""} · ${when}`;

    const metricLines = (opts.metrics ?? []).map((m) => `${m.label}: ${formatMetricValue(m, m.used)} dari ${formatMetricValue(m, m.limit)} (${m.percent}%)`);
    const counts = `Akun ${snap.users.length} · Data member ${snap.referrals.length} · Percobaan input ${snap.attempts.length} · Log audit ${snap.audit.length}`;
    const restoreHelp = `Untuk memulihkan: buka ${env.appUrl}/admin/backup, unggah file ${base}${RMSDB_EXT}. Mode bawaan "Gabungkan" hanya menambah data yang belum ada dan tidak menimpa data lama.${encrypted ? " File .rmsdb terenkripsi dan hanya bisa dibuka server dengan BACKUP_ENCRYPTION_KEY yang sama." : ""}`;

    const text = [
      title,
      `Waktu backup: ${when}`,
      ...(metricLines.length ? ["", "Pemakaian bulan ini:", ...metricLines] : []),
      ...(opts.note ? ["", opts.note] : []),
      "",
      `Isi backup: ${counts}`,
      "",
      `Lampiran: ${base}.xlsx (untuk dibaca) dan ${base}${RMSDB_EXT} (untuk dipulihkan ke RMS).`,
      restoreHelp,
    ].join("\n");

    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#16202c;line-height:1.5">
<h2 style="font-size:18px;margin:0 0 8px">${escapeHtml(title)}</h2>
<p style="margin:0 0 12px;color:#4b5768">Waktu backup: ${escapeHtml(when)}</p>
${
  opts.metrics?.length
    ? `<table cellpadding="6" style="border-collapse:collapse;margin:0 0 12px"><tr style="background:#eef1f4"><th align="left">Metrik</th><th align="left">Terpakai</th><th align="left">Batas</th><th align="left">%</th></tr>${opts.metrics
        .map((m) => `<tr><td>${escapeHtml(m.label)}</td><td>${escapeHtml(formatMetricValue(m, m.used))}</td><td>${escapeHtml(formatMetricValue(m, m.limit))}</td><td><b>${m.percent}%</b></td></tr>`)
        .join("")}</table>`
    : ""
}
${opts.note ? `<p>${escapeHtml(opts.note)}</p>` : ""}
<p style="margin:0 0 12px">Isi backup: ${escapeHtml(counts)}</p>
<p style="margin:0 0 12px">Lampiran: <b>${escapeHtml(base)}.xlsx</b> untuk dibaca dan <b>${escapeHtml(base + RMSDB_EXT)}</b> untuk dipulihkan ke RMS.</p>
<p style="margin:0;color:#4b5768">${escapeHtml(restoreHelp)}</p>
</div>`;

    const result = await sendMail({
      subject,
      text,
      html,
      attachments: [
        { filename: `${base}.xlsx`, content: xlsx, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        { filename: `${base}${RMSDB_EXT}`, content: rmsdb, contentType: "application/octet-stream" },
      ],
    });
    const now = new Date().toISOString();
    await redis.hset(metaKey(), { lastSentAt: now, lastReason: opts.reason, lastError: "", lastErrorAt: "" });
    try {
      await writeAudit({
        actorId: opts.actorId ?? null,
        action: "backup.sent",
        entityType: "backup",
        entityId: null,
        metadata: {
          reason: opts.reason,
          recipients: result.recipients,
          file: base,
          encrypted,
          counts: { users: snap.users.length, referrals: snap.referrals.length, attempts: snap.attempts.length, audit: snap.audit.length },
          ...(opts.metrics ? { usage: opts.metrics.map((m) => ({ metric: m.key, percent: m.percent })) } : {}),
        },
      });
    } catch (auditErr) {
      console.error("[rms] backup audit write failed", auditErr instanceof Error ? auditErr.message : typeof auditErr);
    }
    return { ...result, file: base, sentAt: now };
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 300) : "UNKNOWN";
    console.error("[rms] sendBackup failed:", message);
    await redis.hset(metaKey(), { lastError: message, lastErrorAt: new Date().toISOString() }).catch(() => undefined);
    throw e;
  }
}

function monthTag(d = new Date()) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface CheckResult {
  usage: Awaited<ReturnType<typeof getUsage>>["status"];
  sent: boolean;
  reason?: BackupReason;
  newLevels?: { metric: string; level: number }[];
  error?: string;
}

/**
 * Reads usage and sends a backup when a metric crosses a new alert level this month
 * (each level is emailed once), or when the last backup is older than BACKUP_INTERVAL_DAYS.
 */
export async function runUsageCheck(source: "cron" | "activity" | "manual"): Promise<CheckResult> {
  const redis = getRedis();
  const usage = await getUsage({ fresh: true });
  await redis.hset(metaKey(), { lastCheckAt: usage.fetchedAt });
  if (!backupConfig.mailReady) return { usage: usage.status, sent: false, error: "MAIL_NOT_CONFIGURED" };

  if (usage.status === "ok") {
    const levels = alertLevels(backupConfig.thresholdPercent);
    const tag = monthTag();
    const claimed: string[] = [];
    const newLevels: { metric: string; level: number }[] = [];
    for (const m of usage.metrics) {
      const level = reachedLevel(m.percent, levels);
      if (level === null) continue;
      const key = rk(`backup:alert:${tag}:${m.key}:${level}`);
      if (await redis.set(key, "1", { nx: true, ex: 40 * 24 * 3600 })) {
        claimed.push(key);
        newLevels.push({ metric: m.key, level });
      }
    }
    if (newLevels.length) {
      try {
        await sendBackup({ reason: "threshold", metrics: usage.metrics, note: `Pemeriksaan: ${source === "cron" ? "terjadwal" : source === "manual" ? "manual" : "otomatis saat panel dibuka"}.` });
        return { usage: usage.status, sent: true, reason: "threshold", newLevels };
      } catch (e) {
        // Let the next check try again.
        if (claimed.length) await redis.del(...claimed);
        return { usage: usage.status, sent: false, newLevels, error: e instanceof Error ? e.message : "SEND_FAILED" };
      }
    }
  }

  const days = backupConfig.intervalDays;
  if (days > 0) {
    const meta = await getBackupMeta();
    const last = meta.lastSentAt ? Date.parse(meta.lastSentAt) : 0;
    if (!last || Date.now() - last >= days * 24 * 3600 * 1000) {
      const dayKey = rk(`backup:periodic:${new Date().toISOString().slice(0, 10)}`);
      if (await redis.set(dayKey, "1", { nx: true, ex: 2 * 24 * 3600 })) {
        try {
          await sendBackup({ reason: "scheduled", metrics: usage.status === "ok" ? usage.metrics : undefined });
          return { usage: usage.status, sent: true, reason: "scheduled" };
        } catch (e) {
          await redis.del(dayKey);
          return { usage: usage.status, sent: false, error: e instanceof Error ? e.message : "SEND_FAILED" };
        }
      }
    }
  }
  return { usage: usage.status, sent: false };
}

let lastLocalCheck = 0;
const ACTIVITY_INTERVAL_MS = 10 * 60 * 1000;

/**
 * Cheap trigger for page renders: at most once per 10 minutes per server instance, and
 * once per 10 minutes across instances (Redis lock). Never throws.
 */
export async function maybeCheckUsage(): Promise<void> {
  if (Date.now() - lastLocalCheck < ACTIVITY_INTERVAL_MS) return;
  lastLocalCheck = Date.now();
  if (!backupConfig.mailReady) return;
  try {
    const ok = await getRedis().set(rk("backup:check_lock"), "1", { nx: true, ex: ACTIVITY_INTERVAL_MS / 1000 });
    if (!ok) return;
    await runUsageCheck("activity");
  } catch (e) {
    console.error("[rms] usage check failed", e instanceof Error ? e.name : typeof e);
  }
}
