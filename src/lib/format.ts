import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { FALLBACK_TZ } from "@/lib/timezone";

/**
 * Semua fungsi di sini menerima `tz` = zona waktu tampilan perangkat pengguna
 * (lihat src/lib/timezone.ts). Hasilnya deterministik di server dan client
 * untuk input yang sama, jadi aman dipakai di komponen yang di-hydrate.
 */
export const DEFAULT_TZ = FALLBACK_TZ;

export function formatDateTime(iso: string | null | undefined, tz = DEFAULT_TZ): string {
  if (!iso) return "—";
  const at = new Date(iso);
  return `${format(new TZDate(at, tz), "d MMM yyyy, HH.mm", { locale: localeId })} ${tzLabel(tz, at)}`;
}

export function formatDate(iso: string | Date, tz = DEFAULT_TZ): string {
  return format(new TZDate(typeof iso === "string" ? new Date(iso) : iso, tz), "d MMM yyyy", { locale: localeId });
}

export function formatDay(day: string): string {
  // day = YYYY-MM-DD, sudah berupa tanggal kalender di zona tampilan
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return format(new Date(y, m - 1, d), "d MMM", { locale: localeId });
}

const ID_ZONE_LABELS: Record<string, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Ujung_Pandang": "WITA",
  "Asia/Jayapura": "WIT",
};

/**
 * Label singkat zona tampilan: singkatan Indonesia bila ada, selain itu offset
 * UTC (mis. "UTC+9", "UTC+5.30", "UTC−3"). Dihitung tanpa ICU agar sama di
 * server dan browser.
 */
export function tzLabel(tz: string, at: Date | number = Date.now()): string {
  const known = ID_ZONE_LABELS[tz];
  if (known) return known;
  if (tz === "UTC" || tz === "Etc/UTC") return "UTC";
  const minutes = -new TZDate(typeof at === "number" ? at : at.getTime(), tz).getTimezoneOffset();
  if (minutes === 0) return "UTC";
  const sign = minutes > 0 ? "+" : "−";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `.${String(m).padStart(2, "0")}` : ""}`;
}

/** Hari ini sebagai YYYY-MM-DD di zona yang diberikan. */
export function todayIn(tz = DEFAULT_TZ): string {
  return format(new TZDate(Date.now(), tz), "yyyy-MM-dd");
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Awal hari kalender (di zona tampilan) sebagai string ISO UTC. */
export function dayStartUtc(day: string, tz = DEFAULT_TZ): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(new TZDate(y, m - 1, d, 0, 0, 0, tz).getTime()).toISOString();
}

export const nf = new Intl.NumberFormat("id-ID");
