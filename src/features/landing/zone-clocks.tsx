"use client";
import { memo, useEffect, useState } from "react";
import { detectDeviceTimeZone } from "@/lib/timezone";
import { tzLabel } from "@/lib/format";

const ZONES = [
  { tz: "Asia/Jakarta", city: "Jakarta" },
  { tz: "Asia/Makassar", city: "Makassar" },
  { tz: "Asia/Jayapura", city: "Jayapura" },
];

/** Satu data yang sama (UTC), tiga tampilan jam. Zona perangkat pengunjung ditandai. */
export const ZoneClocks = memo(function ZoneClocks() {
  const [now, setNow] = useState<number | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(() => {
      setDevice(detectDeviceTimeZone());
      tick();
    }, 0);
    const t = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return (
    <ul className="grid gap-2">
      {ZONES.map((z) => {
        const time = now
          ? new Intl.DateTimeFormat("id-ID", { timeZone: z.tz, hour: "2-digit", minute: "2-digit" }).format(now)
          : "--.--";
        const mine = device === z.tz;
        return (
          <li key={z.tz} className="flex items-center justify-between rounded-lg border border-border bg-surface px-3.5 py-2.5">
            <span className="text-sm">
              {z.city}
              {mine && <span className="ml-2 rounded-full bg-marker-soft px-2 py-0.5 text-[11px] font-semibold text-foreground">perangkat Anda</span>}
            </span>
            <span className="text-sm font-bold tnum">
              {time} <span className="font-semibold text-muted">{tzLabel(z.tz)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
});
