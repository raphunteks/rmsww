import { CountUp } from "@/components/motion/count-up";
import { cn } from "@/lib/utils";

export interface LedgerItem {
  label: string;
  value: number;
  note?: string;
  marker?: boolean; // highlights "today"
}

/** Statistics as one ruled band of the register, not a row of cards. */
export function LedgerBand({ items }: { items: LedgerItem[] }) {
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-surface sm:grid-cols-3 xl:flex xl:divide-x xl:divide-border">
      {items.map((it) => (
        <div
          key={it.label}
          className={cn(
            "relative min-w-0 flex-1 border-b border-border px-5 py-4 xl:border-b-0 [&:nth-child(2n)]:border-l sm:[&:nth-child(2n)]:border-l-0 sm:[&:not(:nth-child(3n+1))]:border-l xl:!border-l-0",
          )}
        >
          {it.marker && <span aria-hidden className="absolute top-0 left-5 h-[3px] w-8 rounded-b bg-marker" />}
          <dt className="text-sm text-muted">{it.label}</dt>
          <dd className="mt-1 text-[1.75rem] leading-tight font-bold tnum">
            <CountUp value={it.value} />
          </dd>
          {it.note && <p className="mt-0.5 text-xs text-muted">{it.note}</p>}
        </div>
      ))}
    </dl>
  );
}
