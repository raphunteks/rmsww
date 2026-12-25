import "server-only";

/**
 * Backup and usage-monitor configuration. Everything sensitive (SMTP password, recipient
 * addresses, Upstash management key, encryption key, cron secret) comes from the
 * environment only: nothing here has a real default.
 */

function read(name: string): string | undefined {
  const v = unquote(process.env[name]?.trim());
  return v ? v : undefined;
}

function num(name: string, fallback: number, min = 0): number {
  const raw = read(name);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = read(name)?.toLowerCase();
  if (raw === undefined) return fallback;
  return raw === "1" || raw === "true" || raw === "yes";
}

/** Strips one layer of surrounding quotes that some env editors keep (MAIL_FROM="..."). */
function unquote(v: string | undefined): string | undefined {
  if (!v) return v;
  const m = v.match(/^(['"])(.*)\1$/s);
  return m ? m[2] : v;
}

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

export const backupConfig = {
  /** Comma/semicolon separated list. Invalid entries are ignored. */
  get recipients(): string[] {
    const raw = read("BACKUP_EMAIL_TO") ?? "";
    const list = raw
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => EMAIL_RE.test(s));
    return [...new Set(list)];
  },

  get smtp(): SmtpConfig | null {
    const host = read("SMTP_HOST");
    if (!host) return null;
    const port = num("SMTP_PORT", 465, 1);
    const user = read("SMTP_USER");
    // Gmail shows app passwords in groups of four; spaces are not part of the password.
    const pass = read("SMTP_PASS")?.replace(/\s+/g, "");
    const from = unquote(read("MAIL_FROM")) ?? user;
    if (!from) return null;
    return { host, port, secure: bool("SMTP_SECURE", port === 465), user, pass, from };
  },

  get mailReady(): boolean {
    return Boolean(this.smtp) && this.recipients.length > 0;
  },

  /** Upstash Developer API (https://api.upstash.com/v2), HTTP Basic: account email + management API key. */
  get upstashApi(): { base: string; email: string; apiKey: string; databaseId: string } | null {
    const email = read("UPSTASH_MGMT_EMAIL");
    const apiKey = read("UPSTASH_MGMT_API_KEY");
    const databaseId = read("UPSTASH_DATABASE_ID");
    if (!email || !apiKey || !databaseId) return null;
    const base = (read("UPSTASH_API_BASE") ?? "https://api.upstash.com/v2").replace(/\/$/, "");
    return { base, email, apiKey, databaseId };
  },

  /** Plan limits. Defaults match the Upstash free tier shown in the console; override per plan. */
  get limits() {
    return {
      commands: num("USAGE_LIMIT_COMMANDS", 500_000, 1),
      bandwidthBytes: num("USAGE_LIMIT_BANDWIDTH_BYTES", 10_000_000_000, 1),
      storageBytes: num("USAGE_LIMIT_STORAGE_BYTES", 250_000_000, 1),
    };
  },

  /** First alert level in percent; 90 and 95 are added automatically above it. */
  get thresholdPercent(): number {
    return Math.min(Math.max(num("BACKUP_THRESHOLD_PERCENT", 80, 1), 1), 99);
  },

  /** Safety net: send a scheduled backup when the last one is older than this. 0 turns it off. */
  get intervalDays(): number {
    return num("BACKUP_INTERVAL_DAYS", 7, 0);
  },

  /** Optional. When set, the .rmsdb file is encrypted (AES-256-GCM) and needs the same key to restore. */
  get encryptionKey(): string | undefined {
    return read("BACKUP_ENCRYPTION_KEY");
  },

  get cronSecret(): string | undefined {
    return read("CRON_SECRET");
  },
};

/** "nama@contoh.com" → "na••••@contoh.com" for display in the panel. */
export function maskEmail(email: string): string {
  const [local = "", domain] = email.split("@");
  if (!domain) return "•••";
  const keep = local.slice(0, Math.min(2, local.length));
  return `${keep}${"•".repeat(Math.max(3, local.length - keep.length))}@${domain}`;
}
