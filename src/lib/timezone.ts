/**
 * Zona waktu tampilan per perangkat.
 *
 * Semua timestamp disimpan di Redis sebagai UTC (ISO-8601). Yang berubah hanya
 * cara menampilkannya: browser mendeteksi zona waktunya sendiri lewat
 * `Intl.DateTimeFormat().resolvedOptions().timeZone`, lalu mengirimnya sebagai
 * cookie `rms_tz` agar render server (SSR) memakai zona yang sama dan tidak
 * terjadi hydration mismatch. Sebelum terdeteksi, dipakai FALLBACK_TZ.
 *
 * File ini aman dipakai di server maupun client.
 */

export const TZ_COOKIE = "rms_tz";
export const FALLBACK_TZ = "Asia/Makassar";

const TZ_SHAPE = /^[A-Za-z0-9_+\-/]{1,64}$/;

export function isValidTimeZone(tz: string): boolean {
  if (!TZ_SHAPE.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Nilai cookie/parameter mentah → zona IANA yang valid, atau FALLBACK_TZ. */
export function normalizeTimeZone(raw: string | null | undefined): string {
  if (!raw) return FALLBACK_TZ;
  let value = raw.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    return FALLBACK_TZ;
  }
  return isValidTimeZone(value) ? value : FALLBACK_TZ;
}

/** Zona waktu perangkat saat ini (hanya di browser); null bila tidak terbaca. */
export function detectDeviceTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : null;
  } catch {
    return null;
  }
}
