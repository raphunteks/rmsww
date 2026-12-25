import "server-only";
import { backupConfig } from "./config";
import { toMetric, type Metric } from "./levels";

export type UsageResult =
  | { status: "ok"; fetchedAt: string; metrics: Metric[]; plan?: string }
  | { status: "not_configured"; fetchedAt: string }
  | { status: "error"; fetchedAt: string; message: string };

let cache: { at: number; value: UsageResult } | null = null;
const CACHE_MS = 60_000;

interface StatsResponse {
  total_monthly_requests?: number;
  total_monthly_bandwidth?: number;
  current_storage?: number;
  total_monthly_storage?: number;
}

interface DatabaseResponse {
  type?: string;
  db_disk_threshold?: number;
}

async function getJson<T>(url: string, auth: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(res.status === 401 ? "AUTH_401" : res.status === 403 ? "AUTH_403" : `HTTP_${res.status}`);
  return (await res.json()) as T;
}

/**
 * Current-month usage of the Upstash database from the Upstash Developer API
 * (GET /redis/stats/{id} and GET /redis/database/{id}). Cached for one minute per instance.
 * The storage limit comes from the database itself (db_disk_threshold) when it reports one.
 */
export async function getUsage(opts: { fresh?: boolean } = {}): Promise<UsageResult> {
  if (!opts.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const api = backupConfig.upstashApi;
  const fetchedAt = new Date().toISOString();
  let value: UsageResult;
  if (!api) {
    value = { status: "not_configured", fetchedAt };
  } else {
    const auth = Buffer.from(`${api.email}:${api.apiKey}`).toString("base64");
    const id = encodeURIComponent(api.databaseId);
    try {
      const [stats, db] = await Promise.all([
        getJson<StatsResponse>(`${api.base}/redis/stats/${id}`, auth),
        getJson<DatabaseResponse>(`${api.base}/redis/database/${id}`, auth).catch(() => ({}) as DatabaseResponse),
      ]);
      const limits = backupConfig.limits;
      const storageLimit = db.db_disk_threshold && db.db_disk_threshold > 0 ? Math.min(db.db_disk_threshold, limits.storageBytes) : limits.storageBytes;
      value = {
        status: "ok",
        fetchedAt,
        plan: db.type,
        metrics: [
          toMetric("commands", Number(stats.total_monthly_requests ?? 0), limits.commands),
          toMetric("bandwidth", Number(stats.total_monthly_bandwidth ?? 0), limits.bandwidthBytes),
          toMetric("storage", Number(stats.current_storage ?? stats.total_monthly_storage ?? 0), storageLimit),
        ],
      };
    } catch (e) {
      const code = e instanceof Error ? e.message : "UNKNOWN";
      value = {
        status: "error",
        fetchedAt,
        message:
          code === "AUTH_401"
            ? "Upstash menolak kredensial (401). Periksa UPSTASH_MGMT_EMAIL dan UPSTASH_MGMT_API_KEY (bukan REST token database)."
            : code === "AUTH_403"
              ? "Upstash menolak akses database ini (403). Periksa UPSTASH_DATABASE_ID dan hak akses akun."
              : code.startsWith("HTTP_404")
                ? "Database tidak ditemukan. Periksa UPSTASH_DATABASE_ID."
                : "Data pemakaian Upstash belum bisa diambil. Coba lagi sebentar.",
      };
    }
  }
  if (value.status === "ok") cache = { at: Date.now(), value };
  return value;
}

/** Test hook: forget the cached reading. */
export function clearUsageCache() {
  cache = null;
}
