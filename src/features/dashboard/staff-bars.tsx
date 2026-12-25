import type { StaffPerformance } from "@/lib/server/stats";
import { nf } from "@/lib/format";
import { EmptyState } from "@/components/ui/panel";

/** Single-series horizontal bars (accepted per staff) with values printed, plus a compact table. */
export function StaffBars({ rows, limit = 8 }: { rows: StaffPerformance[]; limit?: number }) {
  const list = rows.filter((r) => r.role === "staff" || r.accepted > 0).slice(0, limit);
  const max = Math.max(1, ...list.map((r) => r.accepted));
  if (!list.length) return <EmptyState title="Belum ada aktivitas">Perbandingan staff muncul setelah ada data yang diinput.</EmptyState>;
  return (
    <ul className="grid gap-3">
      {list.map((r) => (
        <li key={r.staffId} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">
              {r.fullName || r.email}
              {!r.isActive && !r.deleted && <span className="text-muted"> (nonaktif)</span>}
            </span>
            <span className="shrink-0 text-muted tnum">
              <span className="font-semibold text-foreground">{nf.format(r.accepted)}</span> diterima · {nf.format(r.duplicate)} duplikat
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-2" aria-hidden>
            <div className="h-2 rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.max(2, (r.accepted / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
