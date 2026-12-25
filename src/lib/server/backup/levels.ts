/** Pure helpers for usage thresholds (unit tested; no server imports). */

export type MetricKey = "commands" | "bandwidth" | "storage";

export interface Metric {
  key: MetricKey;
  label: string;
  used: number;
  limit: number;
  /** 0-100+, one decimal. */
  percent: number;
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  commands: "Commands",
  bandwidth: "Bandwidth",
  storage: "Storage",
};

export function toMetric(key: MetricKey, used: number, limit: number): Metric {
  const safeLimit = limit > 0 ? limit : 1;
  const percent = Math.round((Math.max(used, 0) / safeLimit) * 1000) / 10;
  return { key, label: METRIC_LABELS[key], used: Math.max(used, 0), limit: safeLimit, percent };
}

/** Alert levels: the configured threshold, then 90 and 95 when they are above it. */
export function alertLevels(threshold: number): number[] {
  return [...new Set([threshold, 90, 95].filter((l) => l >= threshold))].sort((a, b) => a - b);
}

/** Highest level a metric has reached, or null below the first level. */
export function reachedLevel(percent: number, levels: number[]): number | null {
  let hit: number | null = null;
  for (const l of levels) if (percent >= l) hit = l;
  return hit;
}

export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n;
  let i = -1;
  do {
    v /= 1000;
    i++;
  } while (v >= 1000 && i < units.length - 1);
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}

export function formatMetricValue(m: Pick<Metric, "key">, n: number): string {
  if (m.key === "commands") return new Intl.NumberFormat("id-ID").format(n);
  return formatBytes(n);
}
