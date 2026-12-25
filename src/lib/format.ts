import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";

export const DEFAULT_TZ = "Asia/Makassar";

export function formatDateTime(iso: string | null | undefined, tz = DEFAULT_TZ): string {
  if (!iso) return "—";
  return `${format(new TZDate(iso, tz), "d MMM yyyy, HH.mm", { locale: localeId })} ${tzLabel(tz)}`;
}

export function formatDate(iso: string | Date, tz = DEFAULT_TZ): string {
  return format(new TZDate(typeof iso === "string" ? new Date(iso) : iso, tz), "d MMM yyyy", { locale: localeId });
}

export function formatDay(day: string): string {
  // day = YYYY-MM-DD (already a WITA calendar date)
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return format(new Date(y, m - 1, d), "d MMM", { locale: localeId });
}

export function tzLabel(tz: string): string {
  return tz === "Asia/Makassar" ? "WITA" : tz === "Asia/Jakarta" ? "WIB" : tz === "Asia/Jayapura" ? "WIT" : tz;
}

/** Today as YYYY-MM-DD in the given zone. */
export function todayIn(tz = DEFAULT_TZ): string {
  return format(new TZDate(Date.now(), tz), "yyyy-MM-dd");
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Start of a WITA (or configured zone) calendar day as a UTC ISO string. */
export function dayStartUtc(day: string, tz = DEFAULT_TZ): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(new TZDate(y, m - 1, d, 0, 0, 0, tz).getTime()).toISOString();
}

export const nf = new Intl.NumberFormat("id-ID");
