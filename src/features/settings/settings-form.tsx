"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import type { AppSettings } from "@/lib/server/stats";
import { saveSettingsAction } from "./actions";

const ZONES = [
  ["Asia/Makassar", "WITA — Asia/Makassar"],
  ["Asia/Jakarta", "WIB — Asia/Jakarta"],
  ["Asia/Jayapura", "WIT — Asia/Jayapura"],
];

export function SettingsForm({ initial }: { initial: AppSettings }) {
  const [v, setV] = useState({
    timezone: initial.timezone,
    page_size: String(initial.pageSize),
    bulk_limit: String(initial.bulkLimit),
    submit_rate_per_minute: String(initial.submitRatePerMinute),
  });
  const [pending, start] = useTransition();
  return (
    <form
      className="grid max-w-xl gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await saveSettingsAction(v);
          if (res.ok) toast.success("Pengaturan disimpan.");
          else toast.error(res.message);
        });
      }}
    >
      <Field label="Zona waktu tampilan" htmlFor="tz" hint="Data selalu disimpan dalam UTC. Batas hari pada laporan mengikuti zona ini.">
        <NativeSelect id="tz" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })}>
          {ZONES.map(([z, l]) => <option key={z} value={z}>{l}</option>)}
        </NativeSelect>
      </Field>
      <Field label="Jumlah baris per halaman" htmlFor="ps">
        <NativeSelect id="ps" value={v.page_size} onChange={(e) => setV({ ...v, page_size: e.target.value })}>
          {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
        </NativeSelect>
      </Field>
      <Field label="Batas baris input massal" htmlFor="bl" hint="1–500. Batas keras sistem 500 baris per kiriman.">
        <Input id="bl" type="number" min={1} max={500} value={v.bulk_limit} onChange={(e) => setV({ ...v, bulk_limit: e.target.value })} />
      </Field>
      <Field label="Batas kiriman per menit per akun" htmlFor="rl" hint="Dijaga di database, berlaku juga untuk akses API langsung.">
        <Input id="rl" type="number" min={1} max={600} value={v.submit_rate_per_minute} onChange={(e) => setV({ ...v, submit_rate_per_minute: e.target.value })} />
      </Field>
      <Button type="submit" disabled={pending} className="justify-self-start">{pending ? "Menyimpan…" : "Simpan pengaturan"}</Button>
    </form>
  );
}
