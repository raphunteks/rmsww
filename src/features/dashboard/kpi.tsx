import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { CountUp } from "@/components/motion/count-up";
import { formatDay, nf } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ---------- Sparkline (SVG murni, dirender di server) ---------- */

export function Sparkline({
  id,
  values,
  days,
  tone = "primary",
  height = 44,
  className,
  label,
}: {
  id: string;
  values: number[];
  days?: string[];
  tone?: "primary" | "danger";
  height?: number;
  className?: string;
  label: string;
}) {
  const w = 160;
  const h = height;
  const pad = 3;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [pad + i * step, h - pad - (v / max) * (h - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${(pad + (values.length - 1) * step).toFixed(1)},${h} L${pad},${h} Z`;
  const last = pts.at(-1);
  const color = tone === "danger" ? "var(--chart-2)" : "var(--chart-1)";
  return (
    <div className={cn("relative", className)} style={{ height: h }}>
    <svg role="img" aria-label={label} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="kpi-reveal block size-full overflow-visible">
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {values.length > 1 && (
        <>
          <path d={area} fill={`url(#spark-${id})`} />
          <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {pts.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="6" fill="transparent">
              <title>{`${days?.[i] ? formatDay(days[i]) : `Hari ${i + 1}`}: ${nf.format(values[i] ?? 0)}`}</title>
            </circle>
          ))}
        </>
      )}
    </svg>
      {last && (
        <span
          aria-hidden
          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-marker"
          style={{ left: `${(last[0] / w) * 100}%`, top: `${(last[1] / h) * 100}%` }}
        />
      )}
    </div>
  );
}

/* ---------- Mini bar (7 hari) ---------- */

export function MiniBars({ values, days, label }: { values: number[]; days?: string[]; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div role="img" aria-label={label} className="flex h-10 items-end gap-1">
      {values.map((v, i) => (
        <span
          key={i}
          title={`${days?.[i] ? formatDay(days[i]) : ""}: ${nf.format(v)}`}
          className={cn("kpi-rise flex-1 origin-bottom rounded-t-[4px] rounded-b-[1px]", i === values.length - 1 ? "bg-marker" : "bg-primary/35")}
          style={{ height: `${Math.max(8, (v / max) * 100)}%`, animationDelay: `${i * 45}ms` }}
        />
      ))}
    </div>
  );
}

/* ---------- Cincin komposisi hasil hari ini ---------- */

export function ResultRing({ accepted, duplicate, invalid }: { accepted: number; duplicate: number; invalid: number }) {
  const total = accepted + duplicate + invalid;
  const r = 42;
  const segs = [
    { v: accepted, color: "var(--color-success)", label: "Diterima" },
    { v: duplicate, color: "var(--chart-2)", label: "Duplikat" },
    { v: invalid, color: "var(--chart-3)", label: "Tidak valid" },
  ];
  const gap = total > 0 && segs.filter((s) => s.v > 0).length > 1 ? 1.5 : 0;
  let offset = 0;
  const rate = total ? Math.round((accepted / total) * 100) : 0;
  return (
    <div className="flex items-center gap-5">
      <div className="relative size-[112px] shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth="10" />
          {total > 0 &&
            segs.map((s) => {
              if (!s.v) return null;
              const len = (s.v / total) * 100;
              const el = (
                <circle
                  key={s.label}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="10"
                  pathLength={100}
                  strokeDasharray={`${Math.max(0, len - gap)} ${100 - Math.max(0, len - gap)}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  className="kpi-ring"
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-xl leading-none font-extrabold tnum">{total ? `${rate}%` : "—"}</p>
            <p className="mt-1 text-[11px] text-muted">diterima</p>
          </div>
        </div>
      </div>
      <ul className="grid gap-1.5 text-sm" aria-label="Komposisi kiriman hari ini">
        {segs.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
            <span className="text-muted">{s.label}</span>
            <span className="ml-auto pl-3 font-semibold tnum">{nf.format(s.v)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Delta vs kemarin ---------- */

export function Delta({ today, yesterday }: { today: number; yesterday: number }) {
  const d = today - yesterday;
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tnum",
        d > 0 ? "bg-success-soft text-success" : d < 0 ? "bg-surface-2 text-muted" : "bg-surface-2 text-muted",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {d === 0 ? "sama dengan kemarin" : `${d > 0 ? "+" : "−"}${nf.format(Math.abs(d))} dari kemarin`}
    </span>
  );
}

/* ---------- Kartu KPI ---------- */

const TONES = {
  primary: "bg-primary-soft text-primary",
  marker: "bg-marker-soft text-[#8a5a00] dark:text-marker",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
} as const;

export function KpiCard({
  icon: Icon,
  label,
  value,
  note,
  tone = "primary",
  children,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  note?: string;
  tone?: keyof typeof TONES;
  children?: React.ReactNode;
}) {
  return (
    <div data-reveal className="group relative flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_0_rgba(22,32,44,0.04),0_12px_28px_-20px_rgba(22,32,44,0.25)] transition-[transform,box-shadow] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:shadow-[0_1px_0_rgba(22,32,44,0.04),0_18px_36px_-20px_rgba(22,32,44,0.35)] dark:shadow-none">
      <div className="flex items-start justify-between gap-3">
        <dt className="text-sm text-muted">{label}</dt>
        <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-xl", TONES[tone])}>
          <Icon className="size-[18px]" strokeWidth={2} />
        </span>
      </div>
      <dd className="mt-2 text-[1.9rem] leading-none font-extrabold tracking-tight tnum">
        <CountUp value={value} />
      </dd>
      {note && <p className="mt-1.5 text-xs text-muted">{note}</p>}
      {children && <div className="mt-auto pt-4">{children}</div>}
    </div>
  );
}
