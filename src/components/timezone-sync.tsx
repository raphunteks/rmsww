"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { detectDeviceTimeZone, TZ_COOKIE } from "@/lib/timezone";

/**
 * Mengirim zona waktu perangkat ke server lewat cookie `rms_tz`.
 * Bila berbeda dari yang dipakai render server, halaman di-refresh sekali
 * (RSC refresh, tanpa reload penuh) agar waktu tampil di zona perangkat.
 * Nama zona IANA hanya berisi [A-Za-z0-9_+-/], aman sebagai nilai cookie.
 * Tidak ada skrip inline, jadi CSP nonce tetap utuh.
 */
export function TimezoneSync({ cookieValue }: { cookieValue: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const device = detectDeviceTimeZone();
    if (!device || device === cookieValue) return;
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${TZ_COOKIE}=${device}; path=/; max-age=31536000; samesite=lax${secure}`;
    router.refresh();
  }, [cookieValue, router]);
  return null;
}
