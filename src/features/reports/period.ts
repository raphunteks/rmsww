import { addDays, todayIn } from "@/lib/format";

export type PeriodKey = "today" | "week" | "month" | "30d" | "90d" | "custom";
export const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: "Hari ini",
  week: "Minggu ini",
  month: "Bulan ini",
  "30d": "30 hari terakhir",
  "90d": "90 hari terakhir",
  custom: "Rentang khusus",
};

const isDay = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** Resolves a reporting period to inclusive calendar days in the viewer's time zone. */
export function resolvePeriod(sp: { period?: string; from?: string; to?: string }, tz: string) {
  const today = todayIn(tz);
  const key = (Object.keys(PERIOD_LABELS) as PeriodKey[]).includes(sp.period as PeriodKey) ? (sp.period as PeriodKey) : "30d";
  let from = today;
  let to = today;
  if (key === "week") {
    const [y, m, d] = today.split("-").map(Number) as [number, number, number];
    const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
    from = addDays(today, -dow);
  } else if (key === "month") from = `${today.slice(0, 8)}01`;
  else if (key === "30d") from = addDays(today, -29);
  else if (key === "90d") from = addDays(today, -89);
  else if (key === "custom") {
    const f = isDay(sp.from) ?? addDays(today, -29);
    const t = isDay(sp.to) ?? today;
    [from, to] = f <= t ? [f, t] : [t, f];
    if (addDays(from, 366) < to) from = addDays(to, -366);
  }
  return { key, from, to, label: PERIOD_LABELS[key] };
}
