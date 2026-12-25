import "server-only";
import { cookies } from "next/headers";
import { normalizeTimeZone, TZ_COOKIE } from "@/lib/timezone";

/** Zona waktu tampilan perangkat yang sedang meminta halaman (cookie rms_tz). */
export async function getViewerTimeZone(): Promise<string> {
  const store = await cookies();
  return normalizeTimeZone(store.get(TZ_COOKIE)?.value);
}
