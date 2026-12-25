"use client";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TrendPoint } from "@/lib/server/stats";
import { formatDay, nf } from "@/lib/format";

const SERIES = [
  { key: "accepted", label: "Diterima", color: "var(--chart-1)", dash: undefined },
  { key: "duplicate", label: "Duplikat", color: "var(--chart-2)", dash: undefined },
  { key: "invalid", label: "Tidak valid", color: "var(--chart-3)", dash: "5 4" },
] as const;

function TipContent({ active, payload, label }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string }) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 font-semibold">{formatDay(label)}</p>
      {SERIES.map((s) => {
        const v = payload.find((p) => p.dataKey === s.key)?.value ?? 0;
        return (
          <p key={s.key} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-2 text-muted">
              <span aria-hidden className="h-0.5 w-3" style={{ background: s.color }} />
              {s.label}
            </span>
            <span className="font-semibold tnum">{nf.format(v)}</span>
          </p>
        );
      })}
    </div>
  );
}

export default function TrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-4 text-sm" aria-label="Keterangan grafik">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-muted">
            <svg width="18" height="6" aria-hidden>
              <line x1="0" y1="3" x2="18" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash} />
            </svg>
            {s.label}
          </li>
        ))}
      </ul>
      <div className="h-64" role="img" aria-label="Grafik tren pengiriman harian: diterima, duplikat, dan tidak valid">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--garis)" strokeDasharray="0" vertical={false} />
            <XAxis dataKey="day" tickFormatter={formatDay} tick={{ fill: "var(--tinta-muted)", fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis allowDecimals={false} tick={{ fill: "var(--tinta-muted)", fontSize: 12 }} axisLine={false} tickLine={false} width={44} />
            <Tooltip content={<TipContent />} cursor={{ stroke: "var(--garis-strong)", strokeWidth: 1 }} />
            {SERIES.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dash}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-primary">Lihat sebagai tabel</summary>
        <div className="mt-2 max-h-60 overflow-auto">
          <table className="w-full text-left">
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="py-1.5">Tanggal</th>
                {SERIES.map((s) => (
                  <th key={s.key} scope="col" className="py-1.5 text-right">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day} className="border-t border-border">
                  <td className="py-1.5">{formatDay(d.day)}</td>
                  <td className="py-1.5 text-right tnum">{nf.format(d.accepted)}</td>
                  <td className="py-1.5 text-right tnum">{nf.format(d.duplicate)}</td>
                  <td className="py-1.5 text-right tnum">{nf.format(d.invalid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
